import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Pool } from "pg";
import {
  setupTestDb,
  seedOrgWithContact,
  teardownTestDb,
  type SeededOrg,
} from "../helpers/db";
import {
  appDb,
  closeAppDb,
  computePhPayslipForEmployee,
  computePhRunItems,
  phCutoffForPeriod,
  postPayrollRun,
} from "../helpers/app-db";
import { DEFAULT_PACK, assertConfirmedPack, withholdingFromBrackets } from "@/lib/ph-payroll/rule-pack";
import { buildRegisterReport, payslipResultFromBreakdown } from "@/lib/ph-payroll/register";
import { payrollEmployee, payrollItem, payrollItemEmployerTax, payrollItemTaxBreakdown, payrollRun } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";

let pool: Pool;
let org: SeededOrg;
let userId: string;

before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool, "ph-payroll");
  await pool.query(`UPDATE "organization" SET "country_code" = 'PH' WHERE "id" = $1`, [
    org.organizationId,
  ]);
  const user = await pool.query<{ id: string }>(
    `INSERT INTO "users" ("email") VALUES ($1) RETURNING "id"`,
    [`ph-payroll-${process.pid}@example.com`]
  );
  userId = user.rows[0].id;
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

test("PH-2026 pack is confirmed and covers semi-monthly and monthly runs", () => {
  assert.doesNotThrow(() => assertConfirmedPack(DEFAULT_PACK));
  assert.deepEqual(phCutoffForPeriod("2026-10-01", "2026-10-15"), {
    cutoff: 1,
    frequency: "SEMI_MONTHLY",
  });
  assert.deepEqual(phCutoffForPeriod("2026-10-16", "2026-10-31"), {
    cutoff: 2,
    frequency: "SEMI_MONTHLY",
  });
  assert.deepEqual(phCutoffForPeriod("2026-10-01", "2026-10-31"), {
    cutoff: "full",
    frequency: "MONTHLY",
  });
});

test("monthly PH payslip uses full statutory shares and MONTHLY TRAIN brackets", () => {
  const employee = {
    id: "00000000-0000-4000-8000-000000000001",
    compensationType: "salary" as const,
    salary: 30_000_000, // ₱300,000/year = ₱25,000/month
    hourlyRate: null,
    isMinimumWageEarner: false,
  } as typeof payrollEmployee.$inferSelect;

  const result = computePhPayslipForEmployee({
    employee,
    periodStart: "2026-10-01",
    periodEnd: "2026-10-31",
    pack: DEFAULT_PACK,
  });
  assert.equal(result.grossCents, 2_500_000);
  assert.equal(result.statutoryEeCents, 207_500); // SSS 1250 + PHIC 625 + PI 200
  assert.equal(result.taxableCents, 2_292_500);
  assert.equal(
    result.withholdingTaxCents,
    withholdingFromBrackets(2_292_500, DEFAULT_PACK.taxBrackets.MONTHLY)
  );
  assert.equal(
    result.grossCents - result.statutoryEeCents - result.withholdingTaxCents,
    result.netCents
  );

  const mwe = computePhPayslipForEmployee({
    employee: { ...employee, isMinimumWageEarner: true },
    periodStart: "2026-10-01",
    periodEnd: "2026-10-31",
    pack: DEFAULT_PACK,
  });
  assert.equal(mwe.withholdingTaxCents, 0);
  assert.ok(mwe.warnings.some((w) => w.includes("Minimum wage earner")));
});

test("PH run items persist and post a balanced GL entry to PH liability accounts", async () => {
  const employeeId = "00000000-0000-4000-8000-000000000002";
  await pool.query(
    `INSERT INTO "payroll_employee"
       ("id", "organization_id", "name", "employee_number", "compensation_type", "salary", "pay_frequency", "start_date", "is_minimum_wage_earner")
     VALUES ($1, $2, 'Maria Santos', 'PH-001', 'salary', 30000000, 'monthly', '2026-01-01', false)`,
    [employeeId, org.organizationId]
  );

  const employees = await appDb.query.payrollEmployee.findMany({
    where: eq(payrollEmployee.organizationId, org.organizationId),
  });
  assert.equal(employees.length, 1);

  const phRun = await computePhRunItems({
    organizationId: org.organizationId,
    periodStart: "2026-10-01",
    periodEnd: "2026-10-31",
    employees,
  });
  assert.equal(phRun.packCode, "PH-2026");
  assert.equal(phRun.items.length, 1);
  const item = phRun.items[0];
  assert.equal(item.grossAmount, 2_500_000);
  assert.equal(item.taxAmount, 207_500 + item.result.withholdingTaxCents);
  assert.equal(item.netAmount, 2_500_000 - item.taxAmount);
  assert.ok(item.taxBreakdown.some((l) => l.taxKind === "ph_sss" && l.amount === 125_000));
  assert.ok(item.taxBreakdown.some((l) => l.taxKind === "ph_philhealth" && l.amount === 62_500));
  assert.ok(item.taxBreakdown.some((l) => l.taxKind === "ph_pagibig" && l.amount === 20_000));
  assert.ok(item.taxBreakdown.some((l) => l.taxKind === "ph_compensation_tax"));
  assert.ok(item.employerTaxBreakdown.some((l) => l.taxKind === "ph_employer_sss" && l.amount === 250_000));
  assert.ok(item.employerTaxBreakdown.some((l) => l.taxKind === "ph_employer_ec" && l.amount === 3_000));

  // Register totals/warnings from the persisted payslip shape.
  const register = buildRegisterReport("2026-10-01", "2026-10-31", [
    {
      employeeNo: "PH-001",
      employeeName: "Maria Santos",
      result: payslipResultFromBreakdown({
        grossCents: item.grossAmount,
        taxCents: item.result.withholdingTaxCents,
        netCents: item.netAmount,
        breakdown: item.taxBreakdown,
        packCode: phRun.packCode,
      }),
    },
  ]);
  assert.equal(register.totals.grossCents, item.grossAmount);
  assert.equal(register.totals.sssCents, 125_000);
  assert.equal(register.totals.philhealthCents, 62_500);
  assert.equal(register.totals.pagibigCents, 20_000);
  assert.equal(register.totals.taxCents, item.result.withholdingTaxCents);
  assert.deepEqual(register.registerWarnings, []);

  // Insert a run + item + breakdowns exactly as the POST route does, then post
  // the GL inside a transaction and roll it back (no leftover journal).
  const posted = await appDb.transaction(async (tx) => {
    const [createdRun] = await tx
      .insert(payrollRun)
      .values({
        organizationId: org.organizationId,
        payPeriodStart: "2026-10-01",
        payPeriodEnd: "2026-10-31",
        rulePackCode: phRun.packCode,
        totalGross: item.grossAmount,
        totalDeductions: item.deductions,
        totalNet: item.netAmount,
      })
      .returning();
    const [createdItem] = await tx
      .insert(payrollItem)
      .values({
        payrollRunId: createdRun.id,
        employeeId,
        type: "regular_salary",
        grossAmount: item.grossAmount,
        taxAmount: item.taxAmount,
        deductions: item.deductions,
        netAmount: item.netAmount,
        preTaxDeductions: 0,
        postTaxDeductions: 0,
      })
      .returning();
    await tx.insert(payrollItemTaxBreakdown).values(
      item.taxBreakdown.map((l) => ({ payrollItemId: createdItem.id, ...l }))
    );
    await tx.insert(payrollItemEmployerTax).values(
      item.employerTaxBreakdown.map((l) => ({ payrollItemId: createdItem.id, ...l }))
    );

    const journalEntryId = await postPayrollRun(
      { organizationId: org.organizationId, userId },
      createdRun.id,
      tx
    );
    assert.ok(journalEntryId, "a balanced journal entry was posted");
    const raw = await tx.execute(
      sql`SELECT coalesce(sum(debit_amount),0)::int AS debit, coalesce(sum(credit_amount),0)::int AS credit
            FROM journal_line WHERE journal_entry_id = ${journalEntryId}`
    );
    const row = raw.rows[0] as { debit: number; credit: number };
    const { debit, credit } = row;
    assert.equal(debit, credit, "journal balances");
    assert.equal(debit, item.grossAmount + 335_500, "gross + employer statutory share");

    const byCode = await tx.execute(
      sql`SELECT a.code, sum(jl.credit_amount)::int AS credit
            FROM journal_line jl JOIN chart_account a ON a.id = jl.account_id
           WHERE jl.journal_entry_id = ${journalEntryId} AND jl.credit_amount > 0
           GROUP BY a.code`
    );
    const credits = Object.fromEntries(
      (byCode.rows as Array<{ code: string; credit: number }>).map((r) => [r.code, r.credit])
    );
    assert.equal(credits["2215"], item.result.withholdingTaxCents);
    assert.equal(credits["2235"], 207_500 + 335_500); // EE + ER statutory
    assert.equal(credits["1100"], item.netAmount);
    throw new Error("ROLLBACK");
  }).catch((err: Error) => {
    if (err.message !== "ROLLBACK") throw err;
  });
  void posted;
  const leaked = await pool.query(`SELECT 1 FROM journal_entry WHERE organization_id = $1`, [
    org.organizationId,
  ]);
  assert.equal(leaked.rowCount, 0, "rolled back verification left no journal");
});
