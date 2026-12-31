/**
 * Adapter between SUSIBooks' existing payroll schema and the ported PH payroll
 * engine (Wagecraft rules, MIT). No UI changes; no core ledger logic modified.
 *
 * For Philippine organizations, `POST /api/v1/payroll/runs` calls
 * `computePhRunItems()` instead of the US-oriented `computeEmployeeWithholding`.
 * The returned figures and breakdowns plug into the existing
 * `payrollItem` / `payrollItemTaxBreakdown` / `payrollItemEmployerTax` /
 * `payrollItemDeduction` tables, so `postPayrollRun()` posts one balanced GL
 * entry to the PH chart of accounts and `generate-payslips` sees the same lines.
 *
 * All monetary amounts are integer centavos.
 */
import { and, eq, gte, lte, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  deductionType,
  employeeDeduction,
  leavePolicy,
  leaveRequest,
  payrollEmployee,
  timesheet,
  timesheetEntry,
  type payrollSettings,
} from "@/lib/db/schema";
import { notDeleted } from "@/lib/db/soft-delete";
import { BIR_DEADLINE_DATA } from "@/lib/ph-payroll/bir-calendar";
import { buildPeriodDays, computePayslip, PH_PAYROLL_CONSTANTS } from "@/lib/ph-payroll/payslip";
import { DEFAULT_PACK, assertConfirmedPack } from "@/lib/ph-payroll/rule-pack";
import type {
  DayRecord,
  Deduction,
  PayslipInput,
  PayslipResult,
  RulePack,
} from "@/lib/ph-payroll/types";
import type { EmployerTaxLine, TaxBreakdownLine } from "@/lib/api/payroll-withholding";

type EmployeeRow = typeof payrollEmployee.$inferSelect;
type SettingsRow = typeof payrollSettings.$inferSelect;

export interface PhDayInputs {
  periodStart: string;
  periodEnd: string;
  daysPerWeek?: 5 | 6;
  /** Official PH regular holidays as ISO dates. */
  regularHolidays?: ReadonlySet<string>;
  /** Worked minutes recorded per date (from approved timesheets). */
  workedMinutesByDate?: ReadonlyMap<string, number>;
  /** Approved leave per date. */
  leaveByDate?: ReadonlyMap<string, "paid" | "unpaid">;
  /** True when approved timesheet entries exist for this employee in the period. */
  hasAttendanceData?: boolean;
  warnings?: string[];
}

/**
 * Port of Wagecraft `inputs.rs::day_type` / `day_record` for the data SUSIBooks
 * actually stores. Regular holidays come from rules/bir/deadlines.json.
 *
 * Absences are inferred only when the employee has approved timesheet entries:
 * organizations that do not track attendance still pay full scheduled days.
 */
export function buildPhDayRecords(input: PhDayInputs): DayRecord[] {
  const daysPerWeek = input.daysPerWeek ?? 5;
  const holidays = input.regularHolidays ?? new Set<string>();
  const worked = input.workedMinutesByDate ?? new Map<string, number>();
  const leave = input.leaveByDate ?? new Map<string, "paid" | "unpaid">();
  const hasAttendance = input.hasAttendanceData ?? false;
  const days = buildPeriodDays(input.periodStart, input.periodEnd, daysPerWeek);

  for (const day of days) {
    const isRegularHoliday = holidays.has(day.date);
    if (isRegularHoliday) {
      day.dayType = day.scheduled ? "regular" : "regularRestDay";
    }
    const workedMinutes = worked.get(day.date);
    const leaveStatus = leave.get(day.date);

    if (workedMinutes !== undefined) {
      day.status = "worked";
      day.workedMinutes = Math.max(0, Math.round(workedMinutes));
      if (day.workedMinutes < PH_PAYROLL_CONSTANTS.DAY_MINUTES) {
        day.undertimeMinutes = PH_PAYROLL_CONSTANTS.DAY_MINUTES - day.workedMinutes;
      }
      if (day.workedMinutes > PH_PAYROLL_CONSTANTS.DAY_MINUTES && !isRegularHoliday) {
        input.warnings?.push(
          `Worked ${day.workedMinutes} min on ${day.date}; hours past 8 need approved overtime to be paid.`
        );
      }
      continue;
    }
    if (isRegularHoliday || !day.scheduled) {
      day.status = "off";
      day.workedMinutes = 0;
      continue;
    }
    if (leaveStatus === "paid") {
      day.status = "paidLeave";
    } else if (leaveStatus === "unpaid") {
      day.status = "unpaidLeave";
    } else {
      day.status = hasAttendance ? "absent" : "worked";
      if (day.status === "worked") day.workedMinutes = PH_PAYROLL_CONSTANTS.DAY_MINUTES;
    }
  }
  return days;
}

/** Semi-monthly cutoff and TRAIN withholding table for a pay period. */
export function phCutoffForPeriod(periodStart: string, periodEnd: string): {
  cutoff: 1 | 2 | "full";
  frequency: "SEMI_MONTHLY" | "MONTHLY";
} {
  const startDay = Number(periodStart.slice(8, 10));
  const spanDays =
    Math.round((Date.parse(`${periodEnd}T00:00:00Z`) - Date.parse(`${periodStart}T00:00:00Z`)) / 86_400_000) + 1;
  if (spanDays >= 25) return { cutoff: "full", frequency: "MONTHLY" };
  return { cutoff: startDay <= 15 ? 1 : 2, frequency: "SEMI_MONTHLY" };
}

export function phRegularHolidays(): Set<string> {
  return new Set(BIR_DEADLINE_DATA.nonWorkingDays2026.map((h) => h.date));
}

export interface PhComputedItem {
  employeeId: string;
  grossAmount: number;
  taxAmount: number; // employee statutory shares + BIR withholding
  deductions: number; // taxAmount + loans/other taken
  netAmount: number;
  preTaxDeductions: number;
  postTaxDeductions: number;
  overtimeHours: number | null;
  overtimeAmount: number | null;
  taxBreakdown: TaxBreakdownLine[];
  employerTaxBreakdown: EmployerTaxLine[];
  loanDeductionRows: Array<{
    deductionTypeId: string;
    amount: number;
    category: "pre_tax" | "post_tax";
  }>;
  result: PayslipResult;
}

function positiveLine(result: PayslipResult, code: string): number {
  return -result.lines.filter((l) => l.code === code).reduce((s, l) => s + l.amountCents, 0);
}

/** Map a computed Wagecraft payslip into SUSIBooks' existing payroll tables. */
export function toPhComputedItem(
  employeeId: string,
  result: PayslipResult,
  loanDeductionRows: PhComputedItem["loanDeductionRows"] = [],
  overtimeHours: number | null = null
): PhComputedItem {
  const line = (taxKind: string, amount: number): TaxBreakdownLine => ({
    jurisdictionLevel: "federal",
    jurisdiction: "PH",
    taxKind,
    amount,
  });
  const taxBreakdown: TaxBreakdownLine[] = [
    line("ph_sss", positiveLine(result, "SSS")),
    line("ph_philhealth", positiveLine(result, "PHILHEALTH")),
    line("ph_pagibig", positiveLine(result, "PAGIBIG")),
    line("ph_compensation_tax", result.withholdingTaxCents),
  ].filter((l) => l.amount > 0);

  const employerTaxBreakdown: EmployerTaxLine[] = [
    line("ph_employer_sss", result.employer.find((l) => l.code === "SSS_ER")?.amountCents ?? 0),
    line("ph_employer_ec", result.employer.find((l) => l.code === "SSS_EC")?.amountCents ?? 0),
    line("ph_employer_philhealth", result.employer.find((l) => l.code === "PHILHEALTH_ER")?.amountCents ?? 0),
    line("ph_employer_pagibig", result.employer.find((l) => l.code === "PAGIBIG_ER")?.amountCents ?? 0),
  ].filter((l) => l.amount > 0);

  const taxAmount = result.statutoryEeCents + result.withholdingTaxCents;
  const postTaxDeductions = result.deductionsCents;
  return {
    employeeId,
    grossAmount: result.grossCents,
    taxAmount,
    deductions: taxAmount + postTaxDeductions,
    netAmount: result.netCents,
    preTaxDeductions: 0,
    postTaxDeductions,
    overtimeHours,
    overtimeAmount: positiveLine(result, "OT"),
    taxBreakdown,
    employerTaxBreakdown,
    loanDeductionRows,
    result,
  };
}

/** Pure entry point: build one employee's PH payslip input and compute it. */
export function computePhPayslipForEmployee(params: {
  employee: EmployeeRow;
  periodStart: string;
  periodEnd: string;
  settings?: SettingsRow | null;
  pack?: RulePack;
  dayInputs?: PhDayInputs;
  deductions?: Deduction[];
  thirteenthMonthAndDeMinimisCents?: number;
}): PayslipResult {
  const pack = params.pack ?? DEFAULT_PACK;
  assertConfirmedPack(pack);
  const { cutoff, frequency } = phCutoffForPeriod(params.periodStart, params.periodEnd);
  const warnings: string[] = [];
  const basis = params.employee.compensationType === "hourly" ? "daily" : "monthly";
  const rateCents =
    basis === "daily"
      ? (params.employee.hourlyRate ?? 0) * 8
      : Math.round(params.employee.salary / 12);
  const days = params.dayInputs
    ? buildPhDayRecords({ ...params.dayInputs, warnings })
    : buildPhDayRecords({ periodStart: params.periodStart, periodEnd: params.periodEnd, warnings });

  const input: PayslipInput = {
    basis,
    rateCents,
    daysPerWeek: 5,
    days,
    cutoff,
    frequency,
    minimumWageEarner: params.employee.isMinimumWageEarner ?? false,
    minimumNetCents: 0,
    deductions: params.deductions ?? [],
    overtime: [],
    allowances: [],
    thirteenthMonthAndDeMinimisCents: params.thirteenthMonthAndDeMinimisCents,
    warnings,
  };
  return computePayslip(input, pack);
}

/**
 * DB-aware run computation for a Philippine organization. Returns one
 * `PhComputedItem` per payable employee, ready to insert into the existing
 * payroll tables.
 */
export async function computePhRunItems(params: {
  organizationId: string;
  periodStart: string;
  periodEnd: string;
  employees: EmployeeRow[];
  settings?: SettingsRow | null;
}): Promise<{ packCode: string; items: PhComputedItem[] }> {
  const pack = DEFAULT_PACK;
  assertConfirmedPack(pack);
  const { organizationId, periodStart, periodEnd, employees } = params;
  const employeeIds = employees.map((e) => e.id);
  const holidays = phRegularHolidays();

  const [leaveRows, timesheetRows, deductionRows] = await Promise.all([
    db
      .select({
        employeeId: leaveRequest.employeeId,
        startDate: leaveRequest.startDate,
        endDate: leaveRequest.endDate,
        leaveType: leavePolicy.leaveType,
      })
      .from(leaveRequest)
      .innerJoin(leavePolicy, eq(leaveRequest.policyId, leavePolicy.id))
      .where(
        and(
          eq(leaveRequest.organizationId, organizationId),
          eq(leaveRequest.status, "approved"),
          inArray(leaveRequest.employeeId, employeeIds),
          lte(leaveRequest.startDate, periodEnd),
          gte(leaveRequest.endDate, periodStart)
        )
      ),
    db
      .select({
        employeeId: timesheet.employeeId,
        date: timesheetEntry.date,
        hours: timesheetEntry.hours,
        shiftType: timesheetEntry.shiftType,
      })
      .from(timesheetEntry)
      .innerJoin(timesheet, eq(timesheetEntry.timesheetId, timesheet.id))
      .where(
        and(
          eq(timesheet.organizationId, organizationId),
          eq(timesheet.status, "approved"),
          inArray(timesheet.employeeId, employeeIds),
          gte(timesheetEntry.date, periodStart),
          lte(timesheetEntry.date, periodEnd)
        )
      ),
    db
      .select({
        employeeId: employeeDeduction.employeeId,
        deductionTypeId: employeeDeduction.deductionTypeId,
        amount: employeeDeduction.amount,
        percent: employeeDeduction.percent,
        category: deductionType.category,
        defaultAmount: deductionType.defaultAmount,
        defaultPercent: deductionType.defaultPercent,
        isActive: employeeDeduction.isActive,
        typeActive: deductionType.isActive,
      })
      .from(employeeDeduction)
      .innerJoin(deductionType, eq(employeeDeduction.deductionTypeId, deductionType.id))
      .where(
        and(
          inArray(employeeDeduction.employeeId, employeeIds),
          notDeleted(employeeDeduction.deletedAt)
        )
      ),
  ]);

  const items: PhComputedItem[] = [];
  for (const emp of employees) {
    const workedMinutesByDate = new Map<string, number>();
    for (const t of timesheetRows) {
      if (t.employeeId !== emp.id) continue;
      workedMinutesByDate.set(t.date, Math.round(t.hours * 60));
    }
    const leaveByDate = new Map<string, "paid" | "unpaid">();
    for (const l of leaveRows) {
      if (l.employeeId !== emp.id) continue;
      for (
        let d = Date.parse(`${l.startDate}T00:00:00Z`);
        d <= Date.parse(`${l.endDate}T00:00:00Z`);
        d += 86_400_000
      ) {
        leaveByDate.set(new Date(d).toISOString().slice(0, 10), l.leaveType === "unpaid" ? "unpaid" : "paid");
      }
    }

    // Load deductions for this employee in order; pass scheduled amounts to the
    // engine so carryover caps net pay in the same order Wagecraft uses.
    const deductions: Deduction[] = [];
    const loanRows: PhComputedItem["loanDeductionRows"] = [];
    for (const d of deductionRows) {
      if (d.employeeId !== emp.id || !d.isActive || !d.typeActive) continue;
      const amount =
        d.amount ??
        (d.percent != null ? Math.round((Math.round(emp.salary / 12) * d.percent) / 100) : null) ??
        d.defaultAmount ??
        (d.defaultPercent != null
          ? Math.round((Math.round(emp.salary / 12) * d.defaultPercent) / 100)
          : 0);
      if (amount <= 0) continue;
      deductions.push({
        kind: d.category === "pre_tax" ? "loan" : "other",
        label: d.deductionTypeId,
        amountCents: amount,
      });
      loanRows.push({ deductionTypeId: d.deductionTypeId, amount, category: d.category });
    }

    const result = computePhPayslipForEmployee({
      employee: emp,
      periodStart,
      periodEnd,
      settings: params.settings,
      pack,
      dayInputs: {
        periodStart,
        periodEnd,
        regularHolidays: holidays,
        workedMinutesByDate,
        leaveByDate,
        hasAttendanceData: workedMinutesByDate.size > 0,
      },
      deductions,
    });

    // Match deductions actually taken (carryover may have reduced them).
    const takenLoanRows = loanRows
      .map((r, index) => ({
        ...r,
        amount:
          deductions[index].amountCents -
          (result.unpaid.find((u) => u.index === index)?.amountCents ?? 0),
      }))
      .filter((r) => r.amount > 0);
    items.push(toPhComputedItem(emp.id, result, takenLoanRows));
  }

  return { packCode: pack.code, items };
}
