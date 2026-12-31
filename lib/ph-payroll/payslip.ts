/**
 * Full PH payslip pipeline (Wagecraft steps 1-7, MIT).
 *
 * Earnings → statutory contributions (SSS, PhilHealth, Pag-IBIG, EC) → BIR
 * withholding (TRAIN) → loans/other deductions with carryover → net pay.
 * Every amount is an integer centavo; line rounding is half away from zero.
 */
import {
  commonDenominator,
  formatPeso,
  roundBp,
  roundRationalHalfAway,
  splitCutoff,
  timeLineNumerator,
} from "./money";
import { factorForDays, premiumFor, sssBracketFor, withholdingFromBrackets } from "./rule-pack";
import type {
  DayRecord,
  DayStatus,
  DayType,
  PayslipInput,
  PayslipLine,
  PayslipResult,
  RulePack,
} from "./types";

const DAY_MINUTES = 480;
const HALF_DAY_MINUTES = 240;

const ORDER = [
  "BASIC",
  "ABSENT",
  "LATE",
  "UNDERTIME",
  "HOLIDAY_PAY",
  "HOLIDAY",
  "REST_DAY",
  "OT",
  "NIGHT_DIFF",
  "ALLOWANCE",
  "SSS",
  "PHILHEALTH",
  "PAGIBIG",
  "TAX",
  "LOAN",
  "DEDUCTION",
];

interface AccumulatedLine {
  code: string;
  label: string;
  numerator: bigint;
  quantity: number;
  taxable: boolean;
}

function isRestDay(dayType: DayType): boolean {
  return (
    dayType === "restDay" ||
    dayType === "specialRestDay" ||
    dayType === "regularRestDay" ||
    dayType === "doubleRegularRestDay"
  );
}

/** Last scheduled ordinary work day before `days[i]` for unworked holiday pay. */
function paidDayBefore(input: PayslipInput, i: number): boolean {
  const status = input.days
    .slice(0, i)
    .toReversed()
    .find((d) => d.scheduled && d.dayType === "ordinary")?.status ?? input.statusBeforePeriod;
  return status === "worked" || status === "paidLeave";
}

function computeEarnings(input: PayslipInput, pack: RulePack, denominator: bigint) {
  const factor = factorForDays(pack, input.daysPerWeek);
  const factorShare = denominator / BigInt(factor); // daily pay in units of 1/D
  const rateMultiplier = input.basis === "monthly" ? 12 : factor;
  const scaledTime = (minutes: number, bp: number) =>
    timeLineNumerator(input.rateCents, minutes, bp, rateMultiplier);
  const acc = new Map<string, AccumulatedLine>();
  const add = (
    code: string,
    label: string,
    numerator: bigint,
    quantity: number,
    taxable = true
  ) => {
    const existing = acc.get(code);
    if (existing) {
      existing.numerator += numerator;
      existing.quantity += quantity;
    } else {
      acc.set(code, { code, label, numerator, quantity, taxable });
    }
  };

  if (input.basis === "monthly") {
    // Semi-monthly cutoffs pay half the monthly rate; a full monthly run pays all.
    const basicShare = input.cutoff === "full" ? denominator : denominator / BigInt(2);
    add("BASIC", "Basic pay", BigInt(input.rateCents) * basicShare, 1);
    const absences = input.days.filter(
      (d) => d.scheduled && (d.status === "absent" || d.status === "unpaidLeave")
    ).length;
    add(
      "ABSENT",
      "Absences",
      -BigInt(absences) * BigInt(input.rateCents) * BigInt(12) * factorShare,
      absences
    );
  } else {
    const paidDays = input.days.filter(
      (d) =>
        (d.status === "worked" && d.dayType === "ordinary") ||
        (d.status === "paidLeave" && d.scheduled)
    ).length;
    // A daily-paid employee's basic pay is paid days × the stated daily rate.
    add(
      "BASIC",
      "Basic pay",
      BigInt(paidDays) * BigInt(input.rateCents) * denominator,
      paidDays
    );
  }

  const late = input.days.reduce((sum, d) => sum + d.lateMinutes, 0);
  add("LATE", "Late", -scaledTime(late, 10000), late);
  const undertime = input.days.reduce((sum, d) => sum + d.undertimeMinutes, 0);
  add(
    "UNDERTIME",
    "Undertime",
    -scaledTime(undertime, 10000),
    undertime
  );

  if (input.basis === "daily") {
    input.days.forEach((day, i) => {
      const unworkedHoliday =
        (day.dayType === "regular" || day.dayType === "doubleRegular") &&
        day.status !== "worked";
      if (unworkedHoliday && paidDayBefore(input, i)) {
        const shareBp = premiumFor(pack, day.dayType).workBp - 10000;
        add("HOLIDAY_PAY", "Holiday pay", scaledTime(DAY_MINUTES, shareBp), 1);
      }
    });
  }

  for (const day of input.days) {
    if (day.status !== "worked") continue;
    const premium = premiumFor(pack, day.dayType);
    const worked = Math.min(day.workedMinutes, DAY_MINUTES);
    if (isRestDay(day.dayType)) {
      add(
        "REST_DAY",
        "Rest day work",
        scaledTime(worked, premium.workBp),
        worked / 60
      );
    } else if (day.dayType !== "ordinary") {
      // Monthly salary already pays the holiday; only the premium is added.
      const shareBp =
        input.basis === "monthly" ? premium.workBp - 10000 : premium.workBp;
      add(
        "HOLIDAY",
        "Holiday work",
        scaledTime(worked, shareBp),
        worked / 60
      );
    }
  }

  for (const ot of input.overtime) {
    const premium = premiumFor(pack, ot.dayType);
    add(
      "OT",
      "Overtime",
      scaledTime(ot.minutes, premium.otBp),
      ot.minutes / 60
    );
  }

  for (const day of input.days) {
    if (day.status !== "worked") continue;
    const premium = premiumFor(pack, day.dayType);
    const bp = Math.round((premium.workBp * pack.settings.nightDiffBp) / 10000);
    add(
      "NIGHT_DIFF",
      "Night differential",
      scaledTime(day.nightMinutes, bp),
      day.nightMinutes / 60
    );
  }
  for (const ot of input.overtime) {
    const premium = premiumFor(pack, ot.dayType);
    const bp = Math.round((premium.otBp * pack.settings.nightDiffBp) / 10000);
    add(
      "NIGHT_DIFF",
      "Night differential",
      scaledTime(ot.nightMinutes, bp),
      ot.nightMinutes / 60
    );
  }

  const lines: PayslipLine[] = [...acc.values()]
    .sort((a, b) => ORDER.indexOf(a.code) - ORDER.indexOf(b.code))
    .map((l) => ({
      code: l.code,
      label: l.label,
      quantity: l.quantity,
      amountCents: roundRationalHalfAway(l.numerator, denominator),
      taxable: l.taxable,
    }))
    .filter((l) => l.amountCents !== 0);

  for (const a of input.allowances) {
    lines.push({
      code: "ALLOWANCE",
      label: a.label,
      quantity: 1,
      amountCents: a.amountCents,
      taxable: a.taxable,
    });
  }

  return { lines, grossCents: lines.reduce((sum, l) => sum + l.amountCents, 0) };
}

function contributionLines(input: PayslipInput, pack: RulePack) {
  // Monthly-paid: monthly rate. Daily-paid: daily rate × paid days per year ÷ 12,
  // rounded to the centavo (Wagecraft contributions::monthly, plan §7.4).
  const monthlyBaseCents =
    input.basis === "monthly"
      ? input.rateCents
      : roundRationalHalfAway(
          BigInt(input.rateCents) * BigInt(factorForDays(pack, input.daysPerWeek)),
          BigInt(12)
        );
  const bracket = sssBracketFor(pack, monthlyBaseCents);

  const ph = pack.settings.philhealth;
  const phBase = Math.max(ph.floorCents, Math.min(monthlyBaseCents, ph.ceilingCents));
  const phPremium = roundBp(phBase, ph.rateBp);
  const phEe = Math.trunc(phPremium / 2);

  const pi = pack.settings.pagibig;
  const piBase = Math.min(monthlyBaseCents, pi.maxBaseCents);
  const piEeRate = monthlyBaseCents <= pi.lowPayLimitCents ? pi.lowRateBp : pi.employeeBp;

  const part = (amount: number) => splitCutoff(amount, input.cutoff);
  const line = (code: string, label: string, amountCents: number): PayslipLine => ({
    code,
    label,
    quantity: 1,
    amountCents,
    taxable: false,
  });

  return {
    employee: [
      line("SSS", "SSS", -part(bracket.eeCents)),
      line("PHILHEALTH", "PhilHealth", -part(phEe)),
      line("PAGIBIG", "Pag-IBIG", -part(roundBp(piBase, piEeRate))),
    ],
    employer: [
      line("SSS_ER", "SSS (employer)", part(bracket.erCents)),
      line("SSS_EC", "Employees' Compensation", part(bracket.ecCents)),
      line("PHILHEALTH_ER", "PhilHealth (employer)", part(phPremium - phEe)),
      line("PAGIBIG_ER", "Pag-IBIG (employer)", part(roundBp(piBase, pi.employerBp))),
    ],
  };
}

export function computePayslip(input: PayslipInput, pack: RulePack): PayslipResult {
  if (!Number.isSafeInteger(input.rateCents) || input.rateCents < 0) {
    throw new Error("rateCents must be a non-negative safe integer");
  }
  const denominator = commonDenominator(factorForDays(pack, input.daysPerWeek));
  const earnings = computeEarnings(input, pack, denominator);
  const lines = [...earnings.lines];
  const contributions = contributionLines(input, pack);
  const statutoryEeCents = -contributions.employee.reduce((s, l) => s + l.amountCents, 0);
  lines.push(...contributions.employee);

  const taxableEarnings = earnings.lines
    .filter((l) => l.taxable)
    .reduce((s, l) => s + l.amountCents, 0);
  let taxableCents = taxableEarnings - statutoryEeCents;

  const warnings = [...(input.warnings ?? [])];
  let withholdingTaxCents = 0;
  if (input.minimumWageEarner) {
    warnings.push("Minimum wage earner: no tax withheld on this payslip.");
  } else {
    const exemptBenefits = Math.min(
      Math.max(0, input.thirteenthMonthAndDeMinimisCents ?? 0),
      pack.settings.thirteenthMonthAndDeMinimisExemptCapCents
    );
    if (exemptBenefits > 0) {
      taxableCents = Math.max(0, taxableCents - exemptBenefits);
      warnings.push(
        `₱${formatPeso(exemptBenefits)} of 13th month / de minimis benefits excluded from taxable income (cap unconfirmed; see rules/unconfirmed-rates.md).`
      );
    }
    const brackets = pack.taxBrackets[input.frequency ?? "SEMI_MONTHLY"];
    withholdingTaxCents = withholdingFromBrackets(taxableCents, brackets);
  }
  if (withholdingTaxCents > 0) {
    lines.push({
      code: "TAX",
      label: "Withholding tax",
      quantity: 1,
      amountCents: -withholdingTaxCents,
      taxable: false,
    });
  }

  let net = earnings.grossCents - statutoryEeCents - withholdingTaxCents;
  const unpaid: PayslipResult["unpaid"] = [];
  input.deductions.forEach((d, index) => {
    const amount = d.amountCents;
    const taken = Math.min(amount, Math.max(0, net - input.minimumNetCents));
    if (taken > 0) {
      lines.push({
        code: d.kind === "loan" ? "LOAN" : "DEDUCTION",
        label: d.label,
        quantity: 1,
        amountCents: -taken,
        taxable: false,
      });
      net -= taken;
    }
    if (taken < amount) {
      unpaid.push({ index, amountCents: amount - taken });
      warnings.push(
        `${d.label}: ₱${formatPeso(amount - taken)} of ₱${formatPeso(amount)} carried over to the next period so net pay stays at ₱${formatPeso(input.minimumNetCents)}.`
      );
    }
  });

  return {
    packCode: pack.code,
    packStatus: pack.status,
    lines,
    employer: contributions.employer,
    grossCents: earnings.grossCents,
    statutoryEeCents,
    employerStatutoryCents: contributions.employer.reduce((s, l) => s + l.amountCents, 0),
    taxableCents,
    withholdingTaxCents,
    deductionsCents: earnings.grossCents - statutoryEeCents - withholdingTaxCents - net,
    netCents: net,
    unpaid,
    warnings,
  };
}

/** Build a calendar-day sequence for a semi-monthly period (golden-case helper). */
export function buildPeriodDays(
  from: string,
  to: string,
  daysPerWeek: 5 | 6
): DayRecord[] {
  const days: DayRecord[] = [];
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  for (let t = start.getTime(); t <= end.getTime(); t += 86_400_000) {
    const date = new Date(t);
    const weekday = date.getUTCDay();
    const scheduled = weekday !== 0 && (weekday !== 6 || daysPerWeek === 6);
    days.push({
      date: date.toISOString().slice(0, 10),
      dayType: scheduled ? "ordinary" : "restDay",
      scheduled,
      status: scheduled ? ("worked" as DayStatus) : ("off" as DayStatus),
      lateMinutes: 0,
      undertimeMinutes: 0,
      workedMinutes: scheduled ? DAY_MINUTES : 0,
      nightMinutes: 0,
    });
  }
  return days;
}

export const PH_PAYROLL_CONSTANTS = { DAY_MINUTES, HALF_DAY_MINUTES };
