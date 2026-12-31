import assert from "node:assert/strict";
import test from "node:test";
import {
  formatPeso,
  parsePesoCents,
  roundBp,
  splitCutoff,
} from "@/lib/ph-payroll/money";
import { buildPeriodDays, computePayslip } from "@/lib/ph-payroll/payslip";
import { buildRegisterReport, registerToCsv } from "@/lib/ph-payroll/register";
import {
  assertConfirmedPack,
  DEFAULT_PACK,
  getRulePack,
  rulePackForDate,
  withholdingFromBrackets,
} from "@/lib/ph-payroll/rule-pack";
import type { PayslipInput } from "@/lib/ph-payroll/types";

function input(overrides: Partial<PayslipInput> = {}): PayslipInput {
  return {
    basis: "monthly",
    rateCents: 2_500_000,
    daysPerWeek: 5,
    days: buildPeriodDays("2026-10-16", "2026-10-31", 5),
    overtime: [],
    allowances: [],
    deductions: [],
    cutoff: 2,
    minimumWageEarner: false,
    minimumNetCents: 0,
    ...overrides,
  };
}

test("integer centavos math rounds half away from zero", () => {
  assert.equal(roundBp(100001, 5000), 50001); // 100001 * 0.5 = 50000.5 → 50001
  assert.equal(roundBp(1, 5000), 1); // 0.5 cent → 1
  assert.equal(roundBp(-1, 5000), -1);
  assert.equal(parsePesoCents("1,149.43"), 114943);
  assert.equal(parsePesoCents("-71.84"), -7184);
  assert.equal(formatPeso(-7184), "-71.84");
  assert.equal(splitCutoff(45833, 1), 22916);
  assert.equal(splitCutoff(45833, 2), 22917);
  assert.equal(splitCutoff(45833, 1) + splitCutoff(45833, 2), 45833);
});

test("rule pack is dated, data-driven, and blocks unconfirmed live use", () => {
  assert.equal(DEFAULT_PACK.code, "PH-2026");
  assert.equal(DEFAULT_PACK.effectiveFrom, "2026-01-01");
  assert.equal(DEFAULT_PACK.status, "confirmed");
  assert.ok((DEFAULT_PACK.sources ?? []).length >= 4, "confirmed pack records official sources");
  assert.equal(rulePackForDate("2026-12-31")?.code, "PH-2026");
  assert.equal(rulePackForDate("2025-12-31"), undefined);
  assert.doesNotThrow(() => assertConfirmedPack(DEFAULT_PACK));
  assert.throws(
    () => assertConfirmedPack({ ...DEFAULT_PACK, status: "unconfirmed" }),
    /unconfirmed/
  );
  assert.throws(() => getRulePack("PH-1999"), /Unknown payroll rule pack/);
  // TRAIN semi-monthly bracket from the pack, with rounding.
  assert.equal(withholdingFromBrackets(1_078_002, DEFAULT_PACK.taxBrackets.SEMI_MONTHLY), 5445);
});

test("13th month / de minimis exemption reduces taxable income up to the cap", () => {
  const base = computePayslip(input(), DEFAULT_PACK);
  assert.equal(base.taxableCents, 1_146_250);
  assert.equal(base.withholdingTaxCents, 15_683);
  const withBenefit = computePayslip(
    input({ thirteenthMonthAndDeMinimisCents: 100_000 }),
    DEFAULT_PACK
  );
  assert.equal(withBenefit.taxableCents, 1_146_250 - 100_000);
  assert.equal(withBenefit.withholdingTaxCents, 683);
  assert.ok(withBenefit.warnings.some((w) => w.includes("cap unconfirmed")));

  // Exemption is capped at ₱90,000 even if a larger benefit is supplied.
  const overCap = computePayslip(
    input({ thirteenthMonthAndDeMinimisCents: 10_000_000 }),
    DEFAULT_PACK
  );
  assert.equal(overCap.taxableCents, 0);
  assert.ok(overCap.warnings.some((w) => w.includes("90,000.00")));
});

test("register totals add up and surface payslip warnings", () => {
  const a = computePayslip(
    input({
      deductions: [{ kind: "loan", label: "Company loan", amountCents: 600_000 }],
      warnings: ["No time-out on Oct 20, 2026, so no hours were counted that day."],
    }),
    DEFAULT_PACK
  );
  const b = computePayslip(
    input({ minimumWageEarner: true, rateCents: 1_200_000 }),
    DEFAULT_PACK
  );
  const report = buildRegisterReport(
    "2026-10-16",
    "2026-10-31",
    [
      { employeeNo: "E-001", employeeName: "Ana", result: a },
      { employeeNo: "E-002", employeeName: "Ben", result: b },
    ],
    [{ employeeNo: "E-003", employeeName: "Cora", reason: "no attendance" }]
  );
  assert.equal(report.rows.length, 2);
  assert.equal(report.totals.grossCents, a.grossCents + b.grossCents);
  assert.equal(report.totals.sssCents, 62_500 + 30_000);
  assert.equal(report.totals.netCents, a.netCents + b.netCents);
  assert.ok(!report.registerWarnings.some((w) => w.includes("unconfirmed rule pack")));
  const unconfirmedReport = buildRegisterReport("2026-10-16", "2026-10-31", [
    {
      employeeNo: "E-001",
      employeeName: "Ana",
      result: { ...a, packStatus: "unconfirmed" },
    },
  ]);
  assert.ok(
    unconfirmedReport.registerWarnings.some((w) => w.includes("unconfirmed rule pack PH-2026"))
  );
  assert.ok(report.registerWarnings.some((w) => w.includes("No time-out")));
  assert.ok(report.registerWarnings.some((w) => w.includes("Minimum wage earner")));
  assert.ok(report.registerWarnings.some((w) => w.includes("Skipped Cora")));

  const csv = registerToCsv(report);
  assert.equal(csv.split("\r\n").length, 4); // header + 2 rows + Total
  assert.ok(csv.includes("Total,"));
});

test("register warns when a period has no payslips", () => {
  const report = buildRegisterReport("2026-10-16", "2026-10-31", []);
  assert.equal(report.rows.length, 0);
  assert.deepEqual(report.registerWarnings, [
    "This period has no payslips yet. Compute the payroll first.",
  ]);
});
