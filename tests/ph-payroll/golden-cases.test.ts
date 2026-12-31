import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parsePesoCents } from "@/lib/ph-payroll/money";
import { buildPeriodDays, computePayslip } from "@/lib/ph-payroll/payslip";
import { DEFAULT_PACK } from "@/lib/ph-payroll/rule-pack";
import type { DayChange, DayStatus, DayType, DeductionKind, PayslipInput } from "./golden-types";

const CASE_DIR = path.join(process.cwd(), "rules/payroll/golden-cases");

interface GoldenCase {
  name: string;
  about: string;
  employee: {
    basis: "monthly" | "daily";
    rate: string;
    daysPerWeek: 5 | 6;
    minimumWageEarner: boolean;
  };
  period: { from: string; to: string; cutoff: 1 | 2 };
  days?: Record<string, DayChange>;
  everyWorkDay?: DayChange;
  statusBeforePeriod?: DayStatus;
  overtime?: Array<{ dayType: DayType; minutes: number; night?: number }>;
  allowances?: Array<{ label: string; amount: string; taxable: boolean }>;
  deductions?: Array<{ kind: DeductionKind; label: string; amount: string }>;
  minimumNet?: string;
  expected: {
    lines: Array<[string, string]>;
    employer: Array<[string, string]>;
    gross: string;
    statutoryEe: string;
    taxable: string;
    withholdingTax: string;
    deductions?: string;
    net: string;
    unpaid: Array<[string, string]>;
    warnings: number;
  };
}

function applyChange(day: PayslipInput["days"][number], change: DayChange) {
  if (change.dayType) day.dayType = change.dayType;
  if (change.status) {
    day.status = change.status;
    day.workedMinutes = change.status === "worked" ? 480 : 0;
  }
  if (change.late !== undefined) day.lateMinutes = change.late;
  if (change.undertime !== undefined) day.undertimeMinutes = change.undertime;
  if (change.worked !== undefined) day.workedMinutes = change.worked;
  if (change.night !== undefined) day.nightMinutes = change.night;
}

function toInput(c: GoldenCase): PayslipInput {
  const days = buildPeriodDays(c.period.from, c.period.to, c.employee.daysPerWeek);
  const changes = Object.entries(c.days ?? {});
  for (const day of days) {
    if (day.scheduled && c.everyWorkDay) applyChange(day, c.everyWorkDay);
    const change = changes.find(([date]) => date === day.date)?.[1];
    if (change) applyChange(day, change);
  }
  for (const [date] of changes) {
    assert.ok(
      date >= c.period.from && date <= c.period.to,
      `${date} is outside ${c.period.from}..${c.period.to}`
    );
  }
  return {
    basis: c.employee.basis,
    rateCents: parsePesoCents(c.employee.rate),
    daysPerWeek: c.employee.daysPerWeek,
    days,
    statusBeforePeriod: c.statusBeforePeriod ?? "worked",
    overtime: (c.overtime ?? []).map((o) => ({
      dayType: o.dayType,
      minutes: o.minutes,
      nightMinutes: o.night ?? 0,
    })),
    allowances: (c.allowances ?? []).map((a) => ({
      label: a.label,
      amountCents: parsePesoCents(a.amount),
      taxable: a.taxable,
    })),
    deductions: (c.deductions ?? []).map((d) => ({
      kind: d.kind,
      label: d.label,
      amountCents: parsePesoCents(d.amount),
    })),
    cutoff: c.period.cutoff,
    minimumWageEarner: c.employee.minimumWageEarner,
    minimumNetCents: c.minimumNet ? parsePesoCents(c.minimumNet) : 0,
  };
}

function pesos(cents: number): string {
  return (cents / 100).toFixed(2);
}

test("every ported Wagecraft golden case matches its hand-worked payslip", () => {
  const files = fs
    .readdirSync(CASE_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();
  assert.equal(files.length, 20, "all 20 golden JSON cases are present");

  const failures: string[] = [];
  for (const file of files) {
    const c = JSON.parse(fs.readFileSync(path.join(CASE_DIR, file), "utf8")) as GoldenCase;
    const slip = computePayslip(toInput(c), DEFAULT_PACK);
    const x = c.expected;
    const check = (what: string, want: string, got: number) => {
      if (parsePesoCents(want) !== got) {
        failures.push(`${file} ${what}: expected ${want}, got ${pesos(got)}`);
      }
    };
    check("gross", x.gross, slip.grossCents);
    check("statutoryEe", x.statutoryEe, slip.statutoryEeCents);
    check("taxable", x.taxable, slip.taxableCents);
    check("withholdingTax", x.withholdingTax, slip.withholdingTaxCents);
    check("deductions", x.deductions ?? "0", slip.deductionsCents);
    check("net", x.net, slip.netCents);
    const gotLines = slip.lines.map((l) => [l.code, pesos(l.amountCents)]);
    assert.deepEqual(gotLines, x.lines, `${file} lines`);
    const gotEmployer = slip.employer.map((l) => [l.code, pesos(l.amountCents)]);
    assert.deepEqual(gotEmployer, x.employer, `${file} employer`);
    const gotUnpaid = slip.unpaid.map((u) => [
      c.deductions?.[u.index].label ?? "",
      pesos(u.amountCents),
    ]);
    assert.deepEqual(gotUnpaid, x.unpaid ?? [], `${file} unpaid`);
    assert.equal(slip.warnings.length, x.warnings, `${file} warnings: ${slip.warnings.join(" | ")}`);
  }
  assert.deepEqual(failures, [], "no golden case differs");
});
