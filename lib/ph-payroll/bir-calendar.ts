/**
 * BIR deadline calendar (ported from uriahg17/buwiz-forms, MIT:
 * `crates/bir-core/src/calendar_rules.rs` and `official_holidays.rs`).
 *
 * Calendar-year and taxable-year views are distinct: a Q4 2026 return is due
 * in January 2027, so it belongs to taxable year 2026 but calendar year 2027.
 * Deadlines roll forward over weekends and the shipped official holidays;
 * any additional BIR-issued deadline override can be passed in.
 */
import calendarData from "@/rules/bir/deadlines.json";
import { manilaTodayIso } from "@/lib/tax/deadlines";
import type { DeadlineRule, DueRule, NonWorkingDay } from "./bir-types";

export type { DeadlineRule, DueRule, NonWorkingDay };

const MS_DAY = 86_400_000;

export const BIR_DEADLINE_DATA = calendarData as unknown as {
  schemaVersion: string;
  status: "confirmed" | "unconfirmed";
  statusNote: string;
  nonWorkingDays2026: NonWorkingDay[];
  rules: DeadlineRule[];
};

const CANONICAL: Record<string, string> = {
  "1601-C": "1601C",
  "1601-EQ": "1601EQ",
  "1601-FQ": "1601FQ",
  "1604-C": "1604C",
  "1604-E": "1604E",
  "1604-F": "1604F",
  "1600-VT": "1600VT",
  "1600-PT": "1600PT",
  "0619-E": "0619E",
  "0619-F": "0619F",
  "1701-Q": "1701Q",
  "1702-Q": "1702Q",
  "2550-Q": "2550Q",
  "2551-Q": "2551Q",
  "2200-C": "2200C",
};

export function canonicalFormCode(displayFormNo: string): string {
  const trimmed = displayFormNo.trim().toUpperCase();
  return CANONICAL[trimmed] ?? trimmed.replace(/[^A-Z0-9]/g, "");
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function utcMs(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function addDays(isoDate: string, days: number): string {
  return new Date(utcMs(isoDate) + days * MS_DAY).toISOString().slice(0, 10);
}

function parts(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return { y, m, d };
}

function lastDayOfMonth(year: number, month: number): string {
  return iso(year, month, new Date(Date.UTC(year, month, 0)).getUTCDate());
}

function nextMonth(year: number, month: number): { y: number; m: number } {
  return month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
}

export interface DeadlineOverride {
  id: string;
  title: string;
  sourceReference: string;
  affectedFormCodes: string[];
  originalDeadline: string;
  adjustedDeadline: string;
}

export interface ResolvedBirDeadline {
  formCode: string;
  displayForm: string;
  formName: string;
  periodLabel: string;
  periodStart: string | null;
  periodEnd: string | null;
  statutoryDate: string;
  dueDate: string;
  adjusted: boolean;
  status: "Normal" | "Weekend Adjusted" | "Holiday Adjusted" | "Extended";
  description: string;
  sourceRef: string;
  statusConfirmed: "confirmed-by-source" | "unconfirmed";
  daysUntil?: number;
}

export function isNonWorkingDay(
  date: string,
  holidays: NonWorkingDay[] = BIR_DEADLINE_DATA.nonWorkingDays2026
): "weekend" | "holiday" | null {
  const weekday = new Date(utcMs(date)).getUTCDay();
  if (weekday === 0 || weekday === 6) return "weekend";
  if (holidays.some((h) => h.date === date)) return "holiday";
  return null;
}

export function nextWorkingDay(
  date: string,
  holidays: NonWorkingDay[] = BIR_DEADLINE_DATA.nonWorkingDays2026
): { date: string; status: "Normal" | "Weekend Adjusted" | "Holiday Adjusted" } {
  const reason = isNonWorkingDay(date, holidays);
  if (!reason) return { date, status: "Normal" };
  let out = addDays(date, 1);
  while (isNonWorkingDay(out, holidays)) out = addDays(out, 1);
  return {
    date: out,
    status: reason === "weekend" ? "Weekend Adjusted" : "Holiday Adjusted",
  };
}

function computeStatutoryDate(
  rule: DeadlineRule,
  taxableYear: number,
  periodIndex: number
): { statutoryDate: string; periodLabel: string; periodStart: string | null; periodEnd: string | null } {
  const due = rule.dueRule;
  if (rule.cadence === "monthly") {
    const month = periodIndex; // 1..12
    const start = iso(taxableYear, month, 1);
    const end = lastDayOfMonth(taxableYear, month);
    const n = nextMonth(taxableYear, month);
    const day =
      due.type === "dayOfFollowingMonth"
        ? month === 12 && "decemberDay" in due && due.decemberDay
          ? due.decemberDay
          : due.day
        : 10;
    return {
      statutoryDate: iso(n.y, n.m, day),
      periodLabel: `${taxableYear}-${String(month).padStart(2, "0")}`,
      periodStart: start,
      periodEnd: end,
    };
  }
  if (rule.cadence === "quarterly") {
    const q = periodIndex; // 1..4
    const start = iso(taxableYear, (q - 1) * 3 + 1, 1);
    const end = lastDayOfMonth(taxableYear, q * 3);
    const after = q === 4 ? { y: taxableYear + 1, m: 1 } : { y: taxableYear, m: q * 3 + 1 };
    let statutoryDate: string;
    if (due.type === "fixedInTaxableYear") {
      const [m, d] = due.quarters[String(q)] ?? [after.m, 25];
      statutoryDate = iso(taxableYear, m, d);
    } else if (due.type === "daysAfterQuarterEnd") {
      statutoryDate = addDays(end, due.days);
    } else if (due.type === "lastDayOfFollowingMonthAfterQuarter") {
      statutoryDate = lastDayOfMonth(after.y, after.m);
    } else if (due.type === "dayOfFollowingMonthAfterQuarter") {
      statutoryDate = iso(after.y, after.m, due.day);
    } else {
      throw new Error(`Unsupported quarterly due rule: ${due.type}`);
    }
    return {
      statutoryDate,
      periodLabel: `${taxableYear} Q${q}`,
      periodStart: start,
      periodEnd: end,
    };
  }
  // annual
  const d =
    due.type === "followingYearFixedOrLeap" && isLeap(taxableYear + 1)
      ? due.leapDay
      : "day" in due
        ? due.day
        : 15;
  const m = "month" in due ? due.month : 4;
  return {
    statutoryDate: iso(taxableYear + 1, m, d),
    periodLabel: `${taxableYear} annual`,
    periodStart: iso(taxableYear, 1, 1),
    periodEnd: iso(taxableYear, 12, 31),
  };
}

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function periodCount(rule: DeadlineRule): number {
  return rule.cadence === "monthly" ? 12 : rule.cadence === "quarterly" ? 4 : 1;
}

/** All statutory occurrences of one form for a taxable year. */
export function resolveDeadlinesForForm(
  formCodeInput: string,
  taxableYear: number,
  options: {
    overrides?: DeadlineOverride[];
    holidays?: NonWorkingDay[];
    todayIso?: string;
  } = {}
): ResolvedBirDeadline[] {
  const code = canonicalFormCode(formCodeInput);
  const rule = BIR_DEADLINE_DATA.rules.find((r) => r.formCodes.includes(code));
  if (!rule) return [];
  const holidays = options.holidays ?? BIR_DEADLINE_DATA.nonWorkingDays2026;
  const overrides = options.overrides ?? [];
  const out: ResolvedBirDeadline[] = [];

  for (let i = 1; i <= periodCount(rule); i++) {
    const base = computeStatutoryDate(rule, taxableYear, i);
    // 1701Q has only Q1-Q3 (Q4 is covered by the annual return).
    if (rule.id === "quarterly-1701q" && i === 4) continue;
    const rolled = nextWorkingDay(base.statutoryDate, holidays);
    let dueDate = rolled.date;
    let status: ResolvedBirDeadline["status"] = rolled.status;

    const override = overrides.find(
      (o) =>
        o.originalDeadline === base.statutoryDate &&
        o.affectedFormCodes.map(canonicalFormCode).includes(code)
    );
    if (override) {
      dueDate = override.adjustedDeadline;
      status = "Extended";
    }

    out.push({
      formCode: code,
      displayForm: rule.displayForm,
      formName: rule.formName,
      periodLabel: base.periodLabel,
      periodStart: base.periodStart,
      periodEnd: base.periodEnd,
      statutoryDate: base.statutoryDate,
      dueDate,
      adjusted: dueDate !== base.statutoryDate,
      status,
      description: rule.description,
      sourceRef: rule.sourceRef,
      statusConfirmed: rule.status,
      ...(options.todayIso
        ? { daysUntil: Math.round((utcMs(dueDate) - utcMs(options.todayIso)) / MS_DAY) }
        : {}),
    });
  }
  return out;
}

/** Next `count` due dates for a form on or after `todayIso` (default Manila today). */
export function upcomingBirDeadlines(
  formCodeInput: string,
  options: {
    todayIso?: string;
    count?: number;
    overrides?: DeadlineOverride[];
    holidays?: NonWorkingDay[];
  } = {}
): ResolvedBirDeadline[] {
  const todayIso = options.todayIso ?? manilaTodayIso();
  const year = parts(todayIso).y;
  const all = [
    ...resolveDeadlinesForForm(formCodeInput, year - 1, options),
    ...resolveDeadlinesForForm(formCodeInput, year, options),
    ...resolveDeadlinesForForm(formCodeInput, year + 1, options),
  ]
    .filter((d) => d.dueDate >= todayIso)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .map((d) => ({
      ...d,
      daysUntil: Math.round((utcMs(d.dueDate) - utcMs(todayIso)) / MS_DAY),
    }));
  return all.slice(0, options.count ?? 4);
}
