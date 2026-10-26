/**
 * 100% Cafe Moto demo — people, payroll, projects and back-office data.
 *
 * Philippine payroll is modelled honestly: the app's built-in payroll-tax
 * engine is US-shaped (FICA/FUTA), so it is switched OFF in settings and the
 * PH statutory pieces (SSS, PhilHealth, Pag-IBIG, TRAIN withholding) are
 * computed by `computeDemoPayroll` below and stored as deduction/tax rows.
 * The rates are simplified demo approximations — see
 * CAFE_MOTO_PAYROLL_ASSUMPTIONS in cafe-moto-data.ts and the demo guide.
 */
import { createHash, randomBytes, randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "../index";
import {
  accrualEntry,
  accrualSchedule,
  advisorAccess,
  advisorAuditLog,
  approvalAction,
  approvalChain,
  approvalChainStep,
  approvalRecord,
  approvalRequest,
  approvalWorkflow,
  approvalWorkflowStep,
  attachment,
  auditLog,
  bankAccount,
  bankImportProfile,
  bankReconciliation,
  bankRule,
  bankStatementImport,
  bankTransaction,
  bill,
  billLine,
  budget,
  budgetLine,
  budgetPeriod,
  bulkImportJob,
  compensationBand,
  compensationReview,
  compensationReviewEntry,
  consolidationGroup,
  consolidationGroupMember,
  consolidationRate,
  contractor,
  contractorPayment,
  dashboardLayout,
  dataBackup,
  deal,
  dealActivity,
  deductionType,
  document,
  documentEmailLog,
  documentFolder,
  documentTemplate,
  employeeDeduction,
  employeeLeaveBalance,
  employeeSchedule,
  employeeTaxConfig,
  entityTag,
  invitation,
  leavePolicy,
  leaveRequest,
  loginHistory,
  milestoneAssignment,
  notification,
  notificationDigestQueue,
  notificationPreference,
  orgInviteLink,
  paymentBatch,
  paymentBatchItem,
  payrollBonus,
  payrollEmployee,
  payrollItem,
  payrollItemDeduction,
  payrollItemEmployerTax,
  payrollItemOvertime,
  payrollItemTaxBreakdown,
  payrollRun,
  payrollSettings,
  payrollTaxPayment,
  payslip,
  pipeline,
  portalAccessToken,
  portalActivityLog,
  project,
  projectBillableItem,
  projectLabel,
  projectMember,
  projectMilestone,
  projectNote,
  projectTask,
  projectTeam,
  projectTeamAssignment,
  projectTeamMember,
  recurringTemplate,
  recurringTemplateLine,
  reminderLog,
  reminderRule,
  reportSchedule,
  revenueEntry,
  revenueSchedule,
  runningTimer,
  savedReport,
  scheduledPayment,
  shiftDefinition,
  tag,
  taskChecklist,
  taskComment,
  taxAllowanceConfig,
  taxBracket,
  taxJurisdiction,
  taxPeriod,
  taxReturnLine,
  timeEntry,
  timesheet,
  timesheetEntry,
  webhook,
  webhookDelivery,
  team,
} from "../schema";
import { COUNTRY_TAX_PROFILES } from "@/lib/api/tax-profiles";
import {
  addDays,
  bump,
  dateStr,
  nextDocNumber,
  postJournal,
  quarterKeyOf,
  pad2,
  type CafeMotoCtx,
  type MonthRef,
} from "./cafe-moto-lib";
import {
  CAFE_MOTO_COMP_BANDS,
  CAFE_MOTO_CONTRACTORS,
  CAFE_MOTO_EMPLOYEES,
  CAFE_MOTO_OPENING,
  CAFE_MOTO_PAYROLL_ASSUMPTIONS,
  CAFE_MOTO_SEASONAL,
  P,
  type EmployeeSeed,
} from "./cafe-moto-data";
import type { OpsRefs } from "./cafe-moto-operations";

// ---------------------------------------------------------------------------
// PH statutory computation (demo approximation — unit-tested)
// ---------------------------------------------------------------------------

export interface DemoPayrollComputation {
  gross: number;
  sssEe: number;
  sssEr: number;
  philEe: number;
  philEr: number;
  pagIbigEe: number;
  pagIbigEr: number;
  mandatoryEe: number;
  employerTotal: number;
  taxableMonthly: number;
  withholding: number;
}

const A = CAFE_MOTO_PAYROLL_ASSUMPTIONS;

function trainAnnualTax(annualTaxableCents: number): number {
  let tax = 0;
  for (const b of A.trainBrackets) {
    if (annualTaxableCents >= b.floorCents) {
      tax = b.baseCents + Math.round(((annualTaxableCents - b.floorCents) * b.rateBp) / 10000);
    }
  }
  return tax;
}

export function computeDemoPayroll(monthlyGrossCents: number): DemoPayrollComputation {
  const gross = Math.max(0, monthlyGrossCents);
  const sssBase = Math.min(gross, A.sssSalaryCreditCapCents);
  const sssEe = Math.round((sssBase * A.sssEmployeeRateBp) / 10000);
  const sssEr = Math.round((sssBase * A.sssEmployerRateBp) / 10000);
  const philBase = Math.min(Math.max(gross, A.philHealthFloorCents), A.philHealthCeilingCents);
  const philHalf = Math.round((philBase * A.philHealthTotalRateBp) / 10000 / 2);
  const pagBase = Math.min(gross, A.pagIbigSalaryCreditCapCents);
  const pagIbigEe = Math.round((pagBase * A.pagIbigEmployeeRateBp) / 10000);
  const pagIbigEr = Math.round((pagBase * A.pagIbigEmployerRateBp) / 10000);
  const mandatoryEe = sssEe + philHalf + pagIbigEe;
  const employerTotal = sssEr + philHalf + pagIbigEr;
  const taxableMonthly = Math.max(0, gross - mandatoryEe);
  const withholding = Math.round(trainAnnualTax(taxableMonthly * 12) / 12);
  return {
    gross,
    sssEe,
    sssEr,
    philEe: philHalf,
    philEr: philHalf,
    pagIbigEe,
    pagIbigEr,
    mandatoryEe,
    employerTotal,
    taxableMonthly,
    withholding,
  };
}

// ---------------------------------------------------------------------------
// Employees and payroll
// ---------------------------------------------------------------------------

interface SeededEmployee {
  seed: EmployeeSeed;
  id: string;
}

async function seedEmployees(ctx: CafeMotoCtx): Promise<SeededEmployee[]> {
  await db.insert(payrollSettings).values({
    organizationId: ctx.orgId,
    defaultTaxRate: 0,
    overtimeThresholdHours: 40,
    overtimeMultiplier: 1.25, // PH ordinary-day overtime premium is +25%
    defaultCurrency: "PHP",
    salaryExpenseAccountCode: "5100",
    // Withholding on compensation payable — NOT the Output VAT default (2200).
    taxPayableAccountCode: "2215",
    bankAccountCode: "1100",
    autoApprovalEnabled: false,
    // The built-in engine computes US FICA/FUTA. Disabled: the demo books PH
    // SSS/PhilHealth/Pag-IBIG as deductions and employer-tax rows instead.
    ssRateBp: 0,
    medicareRateBp: 0,
    addlMedicareRateBp: 0,
    employerFicaEnabled: false,
    futaRateBp: 0,
    sutaRateBp: 0,
    ssWageBaseCents: 0,
    futaWageBaseCents: 0,
    sutaWageBaseCents: 0,
    defaultTaxYear: Number(ctx.anchorDate.slice(0, 4)),
  });

  // TRAIN brackets so the tax-config screens show Philippine withholding.
  const brackets = A.trainBrackets;
  for (let i = 0; i < brackets.length; i++) {
    const b = brackets[i];
    await db.insert(taxBracket).values({
      organizationId: ctx.orgId,
      name: `PH TRAIN withholding — band ${i + 1} (demo)`,
      jurisdictionLevel: "federal",
      jurisdiction: "PH-BIR",
      filingStatus: null,
      taxYear: Number(ctx.anchorDate.slice(0, 4)),
      minIncome: b.floorCents,
      maxIncome: i + 1 < brackets.length ? brackets[i + 1].floorCents : null,
      rate: b.rateBp,
      baseAmountCents: b.baseCents,
      standardDeductionCents: 0,
      isActive: true,
    });
  }
  await db.insert(taxAllowanceConfig).values({
    organizationId: ctx.orgId,
    jurisdictionLevel: "federal",
    jurisdiction: "PH-BIR",
    taxYear: Number(ctx.anchorDate.slice(0, 4)),
    allowanceValueCents: 0,
    standardDeductionCents: 0,
  });
  await db.insert(taxJurisdiction).values({
    organizationId: ctx.orgId,
    country: "PH",
    state: "Palawan",
    city: "Puerto Princesa",
    postalCode: "5300",
    combinedRate: 1200, // 12% VAT — BIR RDO 075 Palawan (demo lookup row)
    source: "manual",
    lastSyncedAt: new Date(),
  });

  const bandIds = new Map<string, string>();
  for (const band of CAFE_MOTO_COMP_BANDS) {
    const [row] = await db
      .insert(compensationBand)
      .values({
        organizationId: ctx.orgId,
        name: band.name,
        level: band.level,
        // Bands are stored as ANNUAL cents like payrollEmployee.salary.
        minSalary: band.minMonthlyCents * 12,
        midSalary: band.midMonthlyCents * 12,
        maxSalary: band.maxMonthlyCents * 12,
        currency: "PHP",
      })
      .returning();
    bandIds.set(band.name, row.id);
  }

  const out: SeededEmployee[] = [];
  for (let i = 0; i < CAFE_MOTO_EMPLOYEES.length; i++) {
    const e = CAFE_MOTO_EMPLOYEES[i];
    const startMonth = ctx.months[0];
    // Most staff pre-date the demo window (business opened 2024).
    const start = dateStr(startMonth.year - 1, ((startMonth.month + (i % 6) - 1) % 12) + 1, 15);
    const ended = e.isActive === false ? ctx.months[ctx.months.length - 1 - (e.endedMonthsAgo ?? 3)].end : null;
    const comp = e.compensationType === "salary" ? computeDemoPayroll(e.monthlyCents) : null;
    const [row] = await db
      .insert(payrollEmployee)
      .values({
        organizationId: ctx.orgId,
        memberId: e.userKey ? ctx.membersByKey.get(e.userKey) ?? null : null,
        name: e.name,
        email: e.email,
        employeeNumber: `EMP-${String(i + 1).padStart(3, "0")}`,
        position: e.position,
        department: e.department,
        compensationType: e.compensationType,
        salary: e.monthlyCents * 12, // schema salary is ANNUAL cents
        hourlyRate: e.hourlyRateCents ?? null,
        payFrequency: e.payFrequency,
        taxRate: comp && comp.withholding > 0 ? 1500 : 0,
        bankAccountNumber: `MOCK-${i % 2 === 0 ? "GCASH" : "BANK"}-${String(1000 + i)}`,
        startDate: start,
        endDate: ended,
        terminationDate: ended,
        terminationReason: ended ? "Resigned — moved to El Nido (mock)" : null,
        ptoBalanceHours: 40 - (i % 3) * 8,
        currency: "PHP",
        compensationBandId: e.band ? bandIds.get(e.band) ?? null : null,
        isActive: e.isActive !== false,
      })
      .returning();
    out.push({ seed: e, id: row.id });
    await db.insert(employeeTaxConfig).values({
      employeeId: row.id,
      filingStatus: "single",
      federalAllowances: 0,
      stateAllowances: 0,
      additionalWithholding: 0,
      exempt: false,
    });
  }
  bump(ctx, "employees", out.length);

  // Deduction types: PH statutory (pre-tax) + common post-tax items.
  const dedTypes: { key: string; name: string; category: "pre_tax" | "post_tax"; description: string }[] = [
    { key: "sss", name: "SSS Contribution (Employee)", category: "pre_tax", description: "Mock table — 5% of monthly salary credit, capped. Confirm the current SSS table before live payroll." },
    { key: "philhealth", name: "PhilHealth Contribution (Employee)", category: "pre_tax", description: "Mock — 2.5% employee share of the 5% premium (floor/ceiling applied)." },
    { key: "pagibig", name: "Pag-IBIG Contribution (Employee)", category: "pre_tax", description: "Mock — 2% up to the ₱10,000 salary-credit cap (₱200 max)." },
    { key: "sss-loan", name: "SSS Salary Loan", category: "post_tax", description: "Amortisation remitted to SSS with contributions." },
    { key: "cash-advance", name: "Cash Advance Recovery", category: "post_tax", description: "Recovery of a salary advance, per signed authorisation." },
    { key: "uniform", name: "Uniform Deposit", category: "post_tax", description: "Refundable on return of uniforms in good condition." },
    { key: "hmo", name: "HMO Dependent Share", category: "post_tax", description: "Employee share for an enrolled dependent (mock benefit)." },
  ];
  const dedIds = new Map<string, string>();
  for (const d of dedTypes) {
    const [row] = await db
      .insert(deductionType)
      .values({ organizationId: ctx.orgId, name: d.name, category: d.category, description: d.description })
      .returning();
    dedIds.set(d.key, row.id);
  }

  const byKey = new Map(out.map((o) => [o.seed.key, o.id]));
  const empDeductions: { emp: string; type: string; amount?: number; percent?: number }[] = [
    { emp: "kitchen-helper", type: "sss-loan", amount: P(850) },
    { emp: "front-desk-2", type: "cash-advance", amount: P(1000) },
    { emp: "server-1", type: "uniform", amount: P(250) },
    { emp: "hostel-manager", type: "hmo", amount: P(1450) },
  ];
  for (const d of empDeductions) {
    await db.insert(employeeDeduction).values({
      employeeId: byKey.get(d.emp)!,
      deductionTypeId: dedIds.get(d.type)!,
      timing: "recurring",
      amount: d.amount ?? null,
      percent: d.percent ?? null,
      startDate: ctx.months[2].start,
    });
  }

  // Shifts & schedules.
  const shiftDefs = [
    { name: "Morning — Café & Kitchen", type: "regular" as const, start: "06:30", end: "14:30", premium: 0 },
    { name: "Swing — Bar & Front Desk", type: "regular" as const, start: "14:00", end: "22:30", premium: 0 },
    { name: "Night — Front Desk / Night Audit", type: "night" as const, start: "22:00", end: "06:00", premium: 10 },
    { name: "Weekend Bar Night", type: "weekend" as const, start: "16:00", end: "23:00", premium: 0 },
  ];
  const shiftIds: string[] = [];
  for (const s of shiftDefs) {
    const [row] = await db
      .insert(shiftDefinition)
      .values({ organizationId: ctx.orgId, name: s.name, shiftType: s.type, startTime: s.start, endTime: s.end, premiumPercent: s.premium })
      .returning();
    shiftIds.push(row.id);
  }
  const scheduleMap: [string, number][] = [
    ["cook-1", 0], ["head-barista", 0], ["server-1", 0], ["housekeeper-1", 0],
    ["bartender", 1], ["front-desk-2", 1], ["cook-2", 1],
    ["night-auditor", 2], ["security", 2],
  ];
  for (const [key, shiftIdx] of scheduleMap) {
    for (const dow of [1, 2, 3, 4, 5]) {
      await db.insert(employeeSchedule).values({
        employeeId: byKey.get(key)!,
        shiftId: shiftIds[shiftIdx],
        dayOfWeek: dow,
        effectiveFrom: ctx.months[0].start,
      });
    }
  }

  // Leave policies, balances, requests.
  const policies: { key: string; name: string; type: "vacation" | "sick" | "personal" | "unpaid"; hours: number }[] = [
    { key: "sil", name: "Service Incentive Leave (5 days)", type: "vacation", hours: 40 },
    { key: "sick", name: "Sick Leave (company-granted)", type: "sick", hours: 40 },
    { key: "emergency", name: "Emergency Leave", type: "personal", hours: 24 },
    { key: "unpaid", name: "Unpaid Leave", type: "unpaid", hours: 0 },
  ];
  const policyIds = new Map<string, string>();
  for (const p of policies) {
    const [row] = await db
      .insert(leavePolicy)
      .values({
        organizationId: ctx.orgId,
        name: p.name,
        leaveType: p.type,
        accrualMethod: "front_loaded",
        accrualRate: p.hours,
        maxBalance: p.hours || null,
        carryOverMax: 0,
      })
      .returning();
    policyIds.set(p.key, row.id);
  }
  const anchorYear = Number(ctx.anchorDate.slice(0, 4));
  for (const emp of out) {
    if (emp.seed.isActive === false) continue;
    for (const p of policies.slice(0, 2)) {
      await db.insert(employeeLeaveBalance).values({
        employeeId: emp.id,
        policyId: policyIds.get(p.key)!,
        balance: p.hours - (emp.seed.key === "housekeeper-1" && p.key === "sil" ? 16 : 0),
        usedHours: emp.seed.key === "housekeeper-1" && p.key === "sil" ? 16 : 0,
        year: anchorYear,
      });
    }
  }
  const m = (i: number) => ctx.months[i];
  const leaveDefs: { emp: string; policy: string; start: string; end: string; hours: number; status: "pending" | "approved" | "rejected" | "cancelled"; reason: string }[] = [
    { emp: "housekeeper-1", policy: "sil", start: dateStr(m(6).year, m(6).month, 10), end: dateStr(m(6).year, m(6).month, 11), hours: 16, status: "approved", reason: "Family trip to Narra (mock)" },
    { emp: "bartender", policy: "sil", start: addDays(ctx.anchorDate, 12), end: addDays(ctx.anchorDate, 14), hours: 24, status: "pending", reason: "Cousin's wedding in Roxas (mock) — awaiting GM approval" },
    { emp: "cook-1", policy: "sil", start: dateStr(m(4).year, m(4).month, 24), end: dateStr(m(4).year, m(4).month, 26), hours: 24, status: "rejected", reason: "Peak-season kitchen coverage (mock rejection)" },
    { emp: "front-desk-1", policy: "sil", start: addDays(ctx.anchorDate, 20), end: addDays(ctx.anchorDate, 22), hours: 24, status: "approved", reason: "Pre-approved break after the high season (mock)" },
    { emp: "server-2", policy: "emergency", start: dateStr(m(7).year, m(7).month, 15), end: dateStr(m(7).year, m(7).month, 15), hours: 8, status: "cancelled", reason: "No longer needed (mock)" },
  ];
  for (const l of leaveDefs) {
    await db.insert(leaveRequest).values({
      organizationId: ctx.orgId,
      employeeId: byKey.get(l.emp)!,
      policyId: policyIds.get(l.policy)!,
      startDate: l.start,
      endDate: l.end,
      hours: l.hours,
      reason: l.reason,
      status: l.status,
      approvedBy: l.status === "approved" || l.status === "rejected" ? ctx.membersByKey.get("manager") ?? null : null,
      approvedAt: l.status === "approved" ? new Date(`${l.start}T08:00:00Z`) : null,
      rejectionReason: l.status === "rejected" ? "Kitchen is short-staffed that weekend — please re-file for the following week." : null,
    });
  }
  bump(ctx, "leaveRequests", leaveDefs.length);

  // Timesheets for the two hourly casuals (weekly) + one rejected sheet.
  const casuals = out.filter((o) => o.seed.compensationType === "hourly");
  for (const casual of casuals) {
    for (let w = 0; w < 4; w++) {
      const end = addDays(ctx.anchorDate, -((3 - w) * 7) - 1);
      const start = addDays(end, -6);
      const status = w < 2 ? "approved" : w === 2 ? "submitted" : "draft";
      const [sheet] = await db
        .insert(timesheet)
        .values({
          organizationId: ctx.orgId,
          employeeId: casual.id,
          periodStart: start,
          periodEnd: end,
          status,
          totalHours: 24,
          submittedAt: status === "draft" ? null : new Date(`${end}T20:00:00Z`),
          approvedBy: status === "approved" ? ctx.membersByKey.get("manager") ?? null : null,
          approvedAt: status === "approved" ? new Date(`${addDays(end, 1)}T09:00:00Z`) : null,
        })
        .returning();
      await db.insert(timesheetEntry).values(
        [0, 2, 4].map((off) => ({
          timesheetId: sheet.id,
          date: addDays(start, off),
          hours: 8,
          shiftType: "regular" as const,
          description: "Weekend cover shift (demo)",
        }))
      );
      bump(ctx, "timesheets");
    }
  }
  const [rejectedSheet] = await db
    .insert(timesheet)
    .values({
      organizationId: ctx.orgId,
      employeeId: byKey.get("casual-waiter")!,
      periodStart: addDays(ctx.anchorDate, -35),
      periodEnd: addDays(ctx.anchorDate, -29),
      status: "rejected",
      totalHours: 16,
      submittedAt: new Date(`${addDays(ctx.anchorDate, -28)}T20:00:00Z`),
      rejectionReason: "Hours don't match the duty roster — please correct and resubmit (demo).",
    })
    .returning();
  void rejectedSheet;

  return out;
}

async function seedPayrollRuns(ctx: CafeMotoCtx, employees: SeededEmployee[]): Promise<void> {
  const byKey = new Map(employees.map((e) => [e.seed.key, e]));
  const managerMember = ctx.membersByKey.get("manager") ?? null;
  const ownerMember = ctx.membersByKey.get("owner") ?? null;

  const [chain] = await db
    .insert(approvalChain)
    .values({ organizationId: ctx.orgId, name: "Payroll approval — GM then Owner", description: "Demo payroll approval chain", isActive: true })
    .returning();
  const stepRows: string[] = [];
  if (managerMember) {
    const [s] = await db.insert(approvalChainStep).values({ chainId: chain.id, stepOrder: 1, approverId: managerMember }).returning();
    stepRows.push(s.id);
  }
  if (ownerMember) {
    const [s] = await db.insert(approvalChainStep).values({ chainId: chain.id, stepOrder: 2, approverId: ownerMember }).returning();
    stepRows.push(s.id);
  }

  const dedTypeId = async (name: string) => {
    const row = await db.query.deductionType.findFirst({
      where: and(eq(deductionType.organizationId, ctx.orgId), eq(deductionType.name, name)),
    });
    return row!.id;
  };
  const sssId = await dedTypeId("SSS Contribution (Employee)");
  const philId = await dedTypeId("PhilHealth Contribution (Employee)");
  const pagId = await dedTypeId("Pag-IBIG Contribution (Employee)");
  const sssLoanId = await dedTypeId("SSS Salary Loan");

  // Pay the opening statutory/WHT payables in month 0 so the rolling
  // remittances tie to the monthly runs that follow.
  const firstMonth = ctx.months[0];
  const openingRemitId = await postJournal(ctx, {
    date: dateStr(firstMonth.year, firstMonth.month, 10),
    description: "Remittance — prior-month SSS/PhilHealth/Pag-IBIG & withholding (opening balances)",
    sourceType: "payroll_remittance",
    reference: "MOCK-REMIT-OPENING",
    legs: [
      { code: "2235", debit: CAFE_MOTO_OPENING.statutoryPayableCents, description: "Statutory contributions remitted" },
      { code: "2215", debit: CAFE_MOTO_OPENING.withholdingCompPayableCents, description: "Withholding on compensation (1601C)" },
      { code: "1100", credit: CAFE_MOTO_OPENING.statutoryPayableCents + CAFE_MOTO_OPENING.withholdingCompPayableCents, description: "Paid by bank" },
    ],
  });
  void openingRemitId;

  const ytd = new Map<string, { gross: number; net: number; tax: number }>();
  const runTotals: { month: MonthRef; statutory: number; wht: number }[] = [];

  const processRun = async (month: MonthRef, opts: { completed: boolean }) => {
    const [run] = await db
      .insert(payrollRun)
      .values({
        organizationId: ctx.orgId,
        payPeriodStart: month.start,
        payPeriodEnd: month.end,
        status: opts.completed ? "completed" : "draft",
        runType: "regular",
        notes: opts.completed
          ? `Monthly payroll — ${month.label}. PH statutory amounts are demo approximations (see guide).`
          : `Draft payroll for ${month.label} — approve and process it from Payroll → Runs to complete the flow.`,
        approvalStatus: opts.completed ? "approved" : "pending",
        approvedBy: opts.completed ? managerMember : null,
        approvedAt: opts.completed ? new Date(`${month.end}T12:00:00Z`) : null,
        processedAt: opts.completed ? new Date(`${month.end}T18:00:00Z`) : null,
      })
      .returning();

    let totalGross = 0;
    let totalNet = 0;
    let statutoryPayable = 0;
    let whtTotal = 0;
    const legsByCcGross = new Map<string, number>();
    const legsByCcEmployer = new Map<string, number>();

    for (const emp of employees) {
      const e = emp.seed;
      if (e.isActive === false && month.index > ctx.months.length - 1 - (e.endedMonthsAgo ?? 3)) continue;
      let gross: number;
      let type: "regular_salary" | "hourly_pay" = "regular_salary";
      if (e.compensationType === "hourly") {
        const hours = e.key === "casual-waiter" ? 64 : 48;
        gross = hours * (e.hourlyRateCents ?? 0);
        type = "hourly_pay";
      } else {
        gross = e.monthlyCents;
      }
      // Peak-month spot bonuses (service-charge style distribution, mock).
      let bonus = 0;
      if (opts.completed && month.index === 3 && ["head-chef", "bartender", "server-1", "housekeeper-1", "night-auditor"].includes(e.key)) {
        bonus = P(1500);
      }
      // Bartender weekend overtime, paid at +25% of the hourly equivalent.
      let overtime = 0;
      let overtimeHours = 0;
      if (e.key === "bartender" && e.compensationType === "salary") {
        overtimeHours = 12;
        const hourlyEq = Math.round(e.monthlyCents / 174); // ≈22 days × 8h
        overtime = Math.round(hourlyEq * 1.25 * overtimeHours);
      }
      const totalGrossEmp = gross + bonus + overtime;
      const comp = computeDemoPayroll(totalGrossEmp);
      const postTax = e.key === "kitchen-helper" ? P(850) : 0; // SSS loan
      const deductionsTotal = comp.mandatoryEe + postTax + comp.withholding;
      const net = totalGrossEmp - deductionsTotal;

      const [item] = await db
        .insert(payrollItem)
        .values({
          payrollRunId: run.id,
          employeeId: emp.id,
          type,
          description: `${month.label} pay — ${e.position}`,
          grossAmount: totalGrossEmp,
          taxAmount: comp.withholding,
          deductions: comp.mandatoryEe + postTax,
          netAmount: net,
          overtimeHours: overtimeHours || null,
          overtimeAmount: overtime || null,
          bonusAmount: bonus || null,
          preTaxDeductions: comp.mandatoryEe,
          postTaxDeductions: postTax,
          currency: "PHP",
        })
        .returning();

      await db.insert(payrollItemDeduction).values([
        { payrollItemId: item.id, deductionTypeId: sssId, amount: comp.sssEe, category: "pre_tax" },
        { payrollItemId: item.id, deductionTypeId: philId, amount: comp.philEe, category: "pre_tax" },
        { payrollItemId: item.id, deductionTypeId: pagId, amount: comp.pagIbigEe, category: "pre_tax" },
        ...(postTax > 0 ? [{ payrollItemId: item.id, deductionTypeId: sssLoanId, amount: postTax, category: "post_tax" as const }] : []),
      ]);
      await db.insert(payrollItemTaxBreakdown).values({
        payrollItemId: item.id,
        jurisdictionLevel: "federal",
        jurisdiction: "PH-BIR",
        taxKind: "withholding_tax_compensation",
        amount: comp.withholding,
      });
      await db.insert(payrollItemEmployerTax).values([
        { payrollItemId: item.id, jurisdictionLevel: "federal", jurisdiction: "PH-SSS", taxKind: "sss_employer", amount: comp.sssEr },
        { payrollItemId: item.id, jurisdictionLevel: "federal", jurisdiction: "PH-PhilHealth", taxKind: "philhealth_employer", amount: comp.philEr },
        { payrollItemId: item.id, jurisdictionLevel: "federal", jurisdiction: "PH-PagIBIG", taxKind: "pagibig_employer", amount: comp.pagIbigEr },
      ]);
      if (overtimeHours > 0) {
        await db.insert(payrollItemOvertime).values({
          payrollItemId: item.id,
          regularHours: 174,
          overtimeHours,
          overtimeMultiplier: 1.25,
          regularAmount: gross,
          overtimeAmount: overtime,
        });
      }
      if (bonus > 0) {
        await db.insert(payrollBonus).values({
          payrollRunId: run.id,
          employeeId: emp.id,
          bonusType: "spot",
          amount: bonus,
          description: "High-season service bonus (mock distribution)",
        });
      }

      totalGross += totalGrossEmp;
      totalNet += net;
      statutoryPayable += comp.mandatoryEe + comp.employerTotal + postTax;
      whtTotal += comp.withholding;
      legsByCcGross.set(e.costCenterCode, (legsByCcGross.get(e.costCenterCode) ?? 0) + totalGrossEmp);
      legsByCcEmployer.set(e.costCenterCode, (legsByCcEmployer.get(e.costCenterCode) ?? 0) + comp.employerTotal);

      if (opts.completed) {
        const running = ytd.get(emp.id) ?? { gross: 0, net: 0, tax: 0 };
        // YTD resets each calendar year.
        const prevYear = month.month === 1 ? { gross: 0, net: 0, tax: 0 } : running;
        const next = { gross: prevYear.gross + totalGrossEmp, net: prevYear.net + net, tax: prevYear.tax + comp.withholding };
        ytd.set(emp.id, next);
        await db.insert(payslip).values({
          payrollRunId: run.id,
          employeeId: emp.id,
          payrollItemId: item.id,
          status: month.index % 3 === 0 ? "viewed" : "sent",
          grossAmount: totalGrossEmp,
          netAmount: net,
          taxAmount: comp.withholding,
          deductionsBreakdown: [
            { name: "SSS (employee)", amount: comp.sssEe, category: "pre_tax" },
            { name: "PhilHealth (employee)", amount: comp.philEe, category: "pre_tax" },
            { name: "Pag-IBIG (employee)", amount: comp.pagIbigEe, category: "pre_tax" },
            ...(postTax > 0 ? [{ name: "SSS salary loan", amount: postTax, category: "post_tax" }] : []),
            { name: "Withholding tax on compensation", amount: comp.withholding, category: "tax" },
          ],
          ytdGross: next.gross,
          ytdNet: next.net,
          ytdTax: next.tax,
          sentAt: new Date(`${month.end}T19:00:00Z`),
          viewedAt: month.index % 3 === 0 ? new Date(`${month.end}T20:30:00Z`) : null,
        });
        bump(ctx, "payslips");
      }
    }

    let journalEntryId: string | null = null;
    if (opts.completed) {
      const legs: Parameters<typeof postJournal>[1]["legs"] = [];
      for (const [cc, cents] of legsByCcGross) legs.push({ code: "5100", debit: cents, description: `Salaries & wages — ${month.label}`, costCenterCode: cc });
      for (const [cc, cents] of legsByCcEmployer) legs.push({ code: "5120", debit: cents, description: `Employer SSS/PhilHealth/Pag-IBIG — ${month.label}`, costCenterCode: cc });
      legs.push({ code: "1100", credit: totalNet, description: "Net pay disbursed (bank/GCash payroll file)" });
      if (statutoryPayable > 0) legs.push({ code: "2235", credit: statutoryPayable, description: "SSS/PhilHealth/Pag-IBIG payable (EE+ER+loans)" });
      if (whtTotal > 0) legs.push({ code: "2215", credit: whtTotal, description: "Withholding tax on compensation payable (1601C)" });
      journalEntryId = await postJournal(ctx, {
        date: month.end,
        description: `Payroll — ${month.label}`,
        sourceType: "payroll",
        sourceId: run.id,
        reference: `PAYROLL-${month.key}`,
        legs,
      });
      runTotals.push({ month, statutory: statutoryPayable, wht: whtTotal });
    }

    await db
      .update(payrollRun)
      .set({ totalGross, totalDeductions: totalGross - totalNet, totalNet, journalEntryId })
      .where(eq(payrollRun.id, run.id));
    bump(ctx, "payrollRuns");

    // Approval records: completed runs approved by the GM; the draft run
    // waits at step 1 so the approvals UI has something real to decide.
    if (managerMember) {
      await db.insert(approvalRecord).values({
        payrollRunId: run.id,
        stepId: stepRows[0] ?? null,
        approverId: managerMember,
        status: opts.completed ? "approved" : "pending",
        comment: opts.completed ? "Checked against the roster and timesheets." : null,
        decidedAt: opts.completed ? new Date(`${month.end}T11:00:00Z`) : null,
      });
    }
    return run.id;
  };

  for (const month of ctx.months.slice(0, -1)) {
    await processRun(month, { completed: true });
  }
  const draftRunId = await processRun(ctx.months[ctx.months.length - 1], { completed: false });

  // Termination / final-pay run for the resigned server.
  const resigned = byKey.get("resigned-server");
  const endMonth = ctx.months[ctx.months.length - 1 - (resigned?.seed.endedMonthsAgo ?? 3)];
  if (resigned) {
    const finalGross = Math.round(resigned.seed.monthlyCents / 2) + P(1800); // half month + unused SIL conversion (mock)
    const comp = computeDemoPayroll(Math.round(resigned.seed.monthlyCents / 2));
    const net = finalGross - comp.mandatoryEe - comp.withholding;
    const [run] = await db
      .insert(payrollRun)
      .values({
        organizationId: ctx.orgId,
        payPeriodStart: endMonth.start,
        payPeriodEnd: dateStr(endMonth.year, endMonth.month, 15),
        status: "completed",
        runType: "termination",
        notes: "Final pay — half month worked plus unused SIL converted to cash (mock computation).",
        approvalStatus: "approved",
        approvedBy: managerMember,
        approvedAt: new Date(`${endMonth.end}T12:00:00Z`),
        totalGross: finalGross,
        totalDeductions: comp.mandatoryEe + comp.withholding,
        totalNet: net,
        processedAt: new Date(`${endMonth.end}T18:00:00Z`),
      })
      .returning();
    const [item] = await db
      .insert(payrollItem)
      .values({
        payrollRunId: run.id,
        employeeId: resigned.id,
        type: "regular_salary",
        description: "Final pay on resignation",
        grossAmount: finalGross,
        taxAmount: comp.withholding,
        deductions: comp.mandatoryEe,
        netAmount: net,
        preTaxDeductions: comp.mandatoryEe,
        currency: "PHP",
      })
      .returning();
    void item;
    const entryId = await postJournal(ctx, {
      date: endMonth.end,
      description: "Final pay — resigned server (demo)",
      sourceType: "payroll",
      sourceId: run.id,
      legs: [
        { code: "5100", debit: finalGross, description: "Final pay", costCenterCode: "RESTAURANT" },
        { code: "5120", debit: comp.employerTotal, description: "Employer statutory on final pay", costCenterCode: "RESTAURANT" },
        { code: "1100", credit: net, description: "Net final pay" },
        { code: "2235", credit: comp.mandatoryEe + comp.employerTotal, description: "Statutory payable" },
        ...(comp.withholding > 0 ? [{ code: "2215", credit: comp.withholding, description: "Withholding payable" }] : []),
      ],
    });
    await db.update(payrollRun).set({ journalEntryId: entryId }).where(eq(payrollRun.id, run.id));
    bump(ctx, "payrollRuns");
  }

  // Monthly statutory remittances for every completed run except the latest.
  for (let i = 0; i < runTotals.length - 1; i++) {
    const t = runTotals[i];
    const next = ctx.months[t.month.index + 1];
    if (!next) continue;
    const remitDate = dateStr(next.year, next.month, 10);
    const legs: Parameters<typeof postJournal>[1]["legs"] = [];
    if (t.statutory > 0) legs.push({ code: "2235", debit: t.statutory, description: `SSS/PhilHealth/Pag-IBIG — ${t.month.label}` });
    if (t.wht > 0) legs.push({ code: "2215", debit: t.wht, description: `1601C withholding — ${t.month.label}` });
    legs.push({ code: "1100", credit: t.statutory + t.wht, description: "Remitted by bank (mock references)" });
    const entryId = await postJournal(ctx, {
      date: remitDate,
      description: `Payroll remittances — ${t.month.label}`,
      sourceType: "payroll_remittance",
      reference: `MOCK-REMIT-${t.month.key}`,
      legs,
    });
    await db.insert(payrollTaxPayment).values([
      {
        organizationId: ctx.orgId,
        periodStart: t.month.start,
        periodEnd: t.month.end,
        jurisdiction: "PH-SSS/PhilHealth/PagIBIG",
        taxKind: "statutory_contributions",
        amount: t.statutory,
        currency: "PHP",
        bankAccountId: ctx.accounts.get("1100") ?? null,
        reference: `MOCK-SSS-${t.month.key}`,
        status: "paid",
        paidAt: new Date(`${remitDate}T10:00:00Z`),
        journalEntryId: entryId,
        createdBy: ctx.membersByKey.get("bookkeeper") ?? null,
      },
      {
        organizationId: ctx.orgId,
        periodStart: t.month.start,
        periodEnd: t.month.end,
        jurisdiction: "PH-BIR",
        taxKind: "1601C_withholding_compensation",
        amount: t.wht,
        currency: "PHP",
        bankAccountId: ctx.accounts.get("1100") ?? null,
        reference: `MOCK-1601C-${t.month.key}`,
        status: "paid",
        paidAt: new Date(`${remitDate}T10:00:00Z`),
        journalEntryId: entryId,
        createdBy: ctx.membersByKey.get("bookkeeper") ?? null,
      },
    ]);
    bump(ctx, "payrollTaxPayments", 2);
  }

  // Contractors and their payments.
  const contractorExpense: Record<string, string> = {
    band: "5990",
    "social-media": "5610",
    electrician: "5250",
    plumber: "5250",
    "tour-guide": "5070",
    photographer: "5610",
  };
  for (const c of CAFE_MOTO_CONTRACTORS) {
    const [row] = await db
      .insert(contractor)
      .values({
        organizationId: ctx.orgId,
        name: c.name,
        company: c.company ?? null,
        email: c.email,
        taxId: "MOCK-TIN",
        hourlyRate: c.hourlyRateCents ?? null,
        currency: "PHP",
        bankAccountNumber: "MOCK-GCASH",
        isActive: true,
      })
      .returning();
    const payments: { amount: number; desc: string; status: "paid" | "pending" | "void"; monthIdx: number; day: number }[] =
      c.key === "band"
        ? [
            { amount: P(4500), desc: "Two weekend acoustic sets", status: "paid", monthIdx: 7, day: 18 },
            { amount: P(4500), desc: "Two weekend acoustic sets", status: "pending", monthIdx: 9, day: 4 },
          ]
        : c.key === "photographer"
          ? [
              { amount: P(18000), desc: "Menu and room photo shoot (void — paid under a corrected invoice)", status: "void", monthIdx: 6, day: 12 },
              { amount: P(18000), desc: "Menu and room photo shoot", status: "paid", monthIdx: 6, day: 15 },
            ]
          : [
              { amount: c.key === "social-media" ? P(12000) : P(3500), desc: c.note.slice(0, 60), status: "paid", monthIdx: 8, day: 14 },
              { amount: c.key === "social-media" ? P(12000) : P(2800), desc: "Current-month engagement (pending)", status: "pending", monthIdx: 9, day: 3 },
            ];
    for (const p of payments) {
      const month = ctx.months[Math.min(p.monthIdx, ctx.months.length - 1)];
      const date = dateStr(month.year, month.month, Math.min(p.day, Number(ctx.anchorDate.slice(8, 10))));
      let journalEntryId: string | null = null;
      if (p.status === "paid") {
        journalEntryId = await postJournal(ctx, {
          date,
          description: `Contractor — ${c.name}: ${p.desc}`,
          sourceType: "contractor_payment",
          legs: [
            { code: contractorExpense[c.key] ?? "5990", debit: p.amount, description: p.desc },
            { code: "1120", credit: p.amount, description: "Paid via GCash (mock ref)" },
          ],
        });
      }
      await db.insert(contractorPayment).values({
        contractorId: row.id,
        amount: p.amount,
        currency: "PHP",
        description: p.desc,
        invoiceNumber: `MOCK-${c.key.toUpperCase()}-${month.key}`,
        periodStart: month.start,
        periodEnd: month.end,
        status: p.status,
        paidAt: p.status === "paid" ? new Date(`${date}T16:00:00Z`) : null,
        journalEntryId,
      });
      bump(ctx, "contractorPayments");
    }
    bump(ctx, "contractors");
  }

  // Compensation review in progress for next year.
  const [review] = await db
    .insert(compensationReview)
    .values({
      organizationId: ctx.orgId,
      name: `Annual pay review — effective ${Number(ctx.anchorDate.slice(0, 4)) + 1}`,
      effectiveDate: `${Number(ctx.anchorDate.slice(0, 4)) + 1}-01-01`,
      status: "in_progress",
      totalBudget: P(450000),
    })
    .returning();
  for (const key of ["head-chef", "head-barista", "front-desk-1", "housekeeper-1", "bartender", "maintenance"]) {
    const emp = byKey.get(key);
    if (!emp) continue;
    const current = emp.seed.monthlyCents * 12;
    const proposed = Math.round(current * 1.06);
    await db.insert(compensationReviewEntry).values({
      reviewId: review.id,
      employeeId: emp.id,
      currentSalary: current,
      proposedSalary: proposed,
      adjustmentPercent: 6,
      reason: "Performance + cost-of-living adjustment (mock review)",
      approved: null,
    });
  }
  void draftRunId;
}

// ---------------------------------------------------------------------------
// Projects, CRM, approvals
// ---------------------------------------------------------------------------

async function seedProjectsAndCrm(ctx: CafeMotoCtx, refs: OpsRefs, employees: SeededEmployee[]): Promise<void> {
  const m = (i: number) => ctx.months[Math.min(i, ctx.months.length - 1)];
  const empByKey = new Map(employees.map((e) => [e.seed.key, e.id]));

  const projectDefs = [
    {
      key: "deck",
      name: "Rooftop Deck Extension (CWIP)",
      description: "New 24-seat rooftop deck above the café — capital project tied to the CWIP asset.",
      status: "active" as const,
      billingType: "non_billable" as const,
      budget: P(900000),
      start: m(6).start,
      end: addDays(ctx.anchorDate, 60),
      contactKey: null as string | null,
      tags: ["capex", "expansion"],
      milestones: [
        { title: "Structural works complete", status: "completed" as const, amount: P(425000) },
        { title: "Roofing & waterproofing", status: "in_progress" as const, amount: P(240000) },
        { title: "Furnishing & soft opening", status: "upcoming" as const, amount: P(235000) },
      ],
      tasks: [
        { title: "Secure building permit amendments", status: "done" as const },
        { title: "Waterproofing inspection with contractor", status: "in_progress" as const },
        { title: "Order outdoor furniture", status: "todo" as const },
        { title: "Plan soft-opening acoustic night", status: "backlog" as const },
      ],
    },
    {
      key: "menu",
      name: "New Menu & Recipe Costing Rollout",
      description: "Re-cost every dish against the BOMs, reprint menus, retrain the line.",
      status: "active" as const,
      billingType: "non_billable" as const,
      budget: P(60000),
      start: m(8).start,
      end: addDays(ctx.anchorDate, 30),
      contactKey: null,
      tags: ["f&b", "costing"],
      milestones: [
        { title: "Recipe cards (BOMs) completed for top 20 sellers", status: "in_progress" as const, amount: P(0) },
        { title: "New menus printed and in service", status: "upcoming" as const, amount: P(0) },
      ],
      tasks: [
        { title: "Weigh & cost the burger line", status: "in_progress" as const },
        { title: "Photograph new dishes", status: "done" as const },
        { title: "Update GrabFood menu prices", status: "todo" as const },
      ],
    },
    {
      key: "ota",
      name: "OTA Listing Refresh & Photo Shoot",
      description: "New photos and copy across Booking.com, Agoda, Hostelworld and Trip.com.",
      status: "completed" as const,
      billingType: "non_billable" as const,
      budget: P(45000),
      start: m(5).start,
      end: m(6).end,
      contactKey: null,
      tags: ["marketing", "ota"],
      milestones: [{ title: "All four listings live with new media", status: "completed" as const, amount: P(0) }],
      tasks: [
        { title: "Shoot dorms at golden hour", status: "done" as const },
        { title: "Rewrite room descriptions (bed-level)", status: "done" as const },
      ],
    },
    {
      key: "riders",
      name: "Harbour Riders Club — Monthly Meetup Retainer",
      description: "Client project: monthly club meetups with catering. Billable costs are on-billed with a markup.",
      status: "active" as const,
      billingType: "milestone" as const,
      budget: P(240000),
      start: m(2).start,
      end: addDays(ctx.anchorDate, 90),
      contactKey: "riders-club" as string | null,
      tags: ["client", "events"],
      milestones: [
        { title: "Anniversary event delivered", status: "completed" as const, amount: P(68500) },
        { title: "Next quarterly ride-out lunch", status: "upcoming" as const, amount: P(38000) },
      ],
      tasks: [
        { title: "Confirm headcount for the next meetup", status: "in_progress" as const },
        { title: "Reserve the function area", status: "todo" as const },
      ],
    },
  ];

  const projectIds = new Map<string, string>();
  for (const def of projectDefs) {
    const [row] = await db
      .insert(project)
      .values({
        organizationId: ctx.orgId,
        name: def.name,
        description: def.description,
        contactId: def.contactKey ? ctx.contacts.get(def.contactKey) ?? null : null,
        status: def.status,
        priority: def.key === "deck" ? "high" : "medium",
        billingType: def.billingType,
        color: def.key === "deck" ? "#f59e0b" : "#10b981",
        budget: def.budget,
        hourlyRate: P(450),
        currency: "PHP",
        startDate: def.start,
        endDate: def.end,
        category: def.key === "riders" ? "Client work" : "Internal",
        tags: def.tags,
        enableMilestones: true,
        enableTasks: true,
        enableTimeTracking: true,
        enableNotes: true,
        enableBilling: def.key === "riders",
      })
      .returning();
    projectIds.set(def.key, row.id);
    bump(ctx, "projects");

    const managerMember = ctx.membersByKey.get("manager");
    const bookkeeperMember = ctx.membersByKey.get("bookkeeper");
    if (managerMember) {
      await db.insert(projectMember).values({ projectId: row.id, memberId: managerMember, role: "manager", costRate: P(260) });
    }
    if (bookkeeperMember) {
      await db.insert(projectMember).values({ projectId: row.id, memberId: bookkeeperMember, role: "contributor", costRate: P(140) });
    }

    for (const [i, ms] of def.milestones.entries()) {
      const [msRow] = await db
        .insert(projectMilestone)
        .values({
          projectId: row.id,
          title: ms.title,
          status: ms.status,
          amount: ms.amount,
          invoicedAmountCents: ms.status === "completed" && def.key === "riders" ? ms.amount : 0,
          progressPercent: ms.status === "completed" ? 100 : ms.status === "in_progress" ? 55 : 0,
          dueDate: addDays(def.start, 30 * (i + 1)),
          completedAt: ms.status === "completed" ? new Date(`${addDays(def.start, 30 * (i + 1))}T12:00:00Z`) : null,
          sortOrder: i,
        })
        .returning();
      if (def.key === "deck" && i === 1) {
        await db.insert(milestoneAssignment).values({
          milestoneId: msRow.id,
          employeeId: empByKey.get("maintenance") ?? null,
          amount: P(8000),
          description: "Site supervision allowance on milestone completion (mock)",
          isPaid: false,
        });
      }
    }

    let firstTaskId: string | null = null;
    for (const [i, t] of def.tasks.entries()) {
      const [task] = await db
        .insert(projectTask)
        .values({
          projectId: row.id,
          title: t.title,
          status: t.status,
          priority: i === 0 ? "high" : "medium",
          assigneeId: managerMember ?? null,
          createdById: ctx.ownerUserId,
          dueDate: addDays(ctx.anchorDate, 7 * (i + 1)),
          estimatedMinutes: 240,
          labels: def.tags.slice(0, 1),
          sortOrder: i,
          completedAt: t.status === "done" ? new Date(`${m(8).end}T15:00:00Z`) : null,
        })
        .returning();
      if (!firstTaskId) firstTaskId = task.id;
      if (i === 0) {
        await db.insert(taskChecklist).values([
          { taskId: task.id, title: "Gather supplier quotes", isCompleted: true, sortOrder: 0 },
          { taskId: task.id, title: "Get GM sign-off", isCompleted: t.status === "done", sortOrder: 1 },
          { taskId: task.id, title: "File the paperwork in Documents", isCompleted: false, sortOrder: 2 },
        ]);
        await db.insert(taskComment).values({
          taskId: task.id,
          authorId: ctx.usersByKey.get("manager") ?? ctx.ownerUserId,
          content: "Demo comment — on track; waiting on the supplier's revised quote.",
        });
      }
    }

    await db.insert(projectNote).values({
      projectId: row.id,
      authorId: ctx.ownerUserId,
      content: `Kick-off note (demo): ${def.description}`,
      isPinned: def.key === "deck",
    });
    await db.insert(projectLabel).values([
      { projectId: row.id, name: "needs-quote", color: "#f59e0b" },
      { projectId: row.id, name: "guest-facing", color: "#10b981" },
    ]);

    // A few time entries from the bookkeeper and manager.
    await db.insert(timeEntry).values([
      {
        projectId: row.id,
        userId: ctx.usersByKey.get("manager") ?? ctx.ownerUserId,
        taskId: firstTaskId,
        date: addDays(ctx.anchorDate, -5),
        description: "Supplier meeting and site check (demo)",
        minutes: 150,
        isBillable: def.key === "riders",
        hourlyRate: P(450),
      },
      {
        projectId: row.id,
        userId: ctx.usersByKey.get("bookkeeper") ?? ctx.ownerUserId,
        date: addDays(ctx.anchorDate, -3),
        description: "Cost tracking and invoice prep (demo)",
        minutes: 95,
        isBillable: def.key === "riders",
        hourlyRate: P(450),
      },
    ]);
    bump(ctx, "timeEntries", 2);

    if (def.key === "menu") {
      await db.insert(runningTimer).values({
        projectId: row.id,
        userId: ctx.usersByKey.get("bookkeeper") ?? ctx.ownerUserId,
        startedAt: new Date(Date.now() - 35 * 60 * 1000),
        description: "Costing the banh mi line — timer left running so it can be stopped in the UI",
        taskId: firstTaskId,
        isBillable: false,
      });
      bump(ctx, "runningTimers");
    }
  }

  // Project-internal team + org-team assignment on the deck project.
  const deckId = projectIds.get("deck")!;
  const [deckTeam] = await db.insert(projectTeam).values({ projectId: deckId, name: "Deck Build Crew", color: "#f59e0b" }).returning();
  const managerMember = ctx.membersByKey.get("manager");
  if (managerMember) await db.insert(projectTeamMember).values({ teamId: deckTeam.id, memberId: managerMember });
  const [opsTeam] = await db.select().from(team).where(eq(team.organizationId, ctx.orgId)).limit(1);
  if (opsTeam) {
    await db
      .insert(projectTeamAssignment)
      .values({ projectId: deckId, teamId: opsTeam.id, defaultRole: "contributor" })
      .onConflictDoNothing();
    bump(ctx, "projectTeamAssignments");
  }

  // Billable item: a beverages bill line on-billed to the riders project.
  if (refs.cycleBill) {
    const lines = await db.select().from(billLine).where(eq(billLine.billId, refs.cycleBill)).limit(1);
    if (lines[0]) {
      await db.insert(projectBillableItem).values({
        organizationId: ctx.orgId,
        projectId: projectIds.get("riders")!,
        sourceType: "bill_line",
        sourceLineId: lines[0].id,
        description: "Beverages for the anniversary event — on-bill with 10% markup",
        costAmount: lines[0].amount,
        markupBasisPoints: 1000,
        billedInvoiceId: refs.ridersEventInvoice ?? null,
        billedAmount: refs.ridersEventInvoice ? Math.round(lines[0].amount * 1.1) : 0,
        billedAt: refs.ridersEventInvoice ? new Date(`${ctx.months[2].end}T10:00:00Z`) : null,
      });
      bump(ctx, "projectBillableItems");
    }
  }

  // ── CRM: one pipeline, deals in every stage, with activities ────────────
  const [pipe] = await db
    .insert(pipeline)
    .values({
      organizationId: ctx.orgId,
      name: "Groups & Events Sales",
      isDefault: true,
      stages: [
        { id: "lead", name: "Lead", color: "#94a3b8" },
        { id: "qualified", name: "Qualified", color: "#38bdf8" },
        { id: "proposal", name: "Proposal Sent", color: "#facc15" },
        { id: "negotiation", name: "Negotiation", color: "#fb923c" },
        { id: "closed_won", name: "Closed Won", color: "#22c55e" },
        { id: "closed_lost", name: "Closed Lost", color: "#ef4444" },
      ],
    })
    .returning();
  const dealDefs: { title: string; stage: string; contactKey: string; value: number; prob: number; won?: boolean; lost?: boolean }[] = [
    { title: "Dive-course group block booking", stage: "closed_won", contactKey: "dive-shop", value: P(17800), prob: 100, won: true },
    { title: "Riders club monthly retainer", stage: "negotiation", contactKey: "riders-club", value: P(240000), prob: 70 },
    { title: "Wedding reception, 80 guests", stage: "closed_lost", contactKey: "guest-Maria Clara", value: P(60000), prob: 0, lost: true },
    { title: "NGO volunteer orientation", stage: "proposal", contactKey: "ngo", value: P(26000), prob: 50 },
    { title: "University field-trip block (120 bed-nights)", stage: "qualified", contactKey: "guest-ana", value: P(84000), prob: 35 },
    { title: "Yoga retreat long-stay (2 weeks)", stage: "lead", contactKey: "guest-emma", value: P(96000), prob: 15 },
  ];
  for (const d of dealDefs) {
    const [dealRow] = await db
      .insert(deal)
      .values({
        organizationId: ctx.orgId,
        pipelineId: pipe.id,
        stageId: d.stage,
        contactId: ctx.contacts.get(d.contactKey) ?? null,
        title: d.title,
        valueCents: d.value,
        currency: "PHP",
        probability: d.prob,
        expectedCloseDate: addDays(ctx.anchorDate, 21),
        assignedTo: ctx.usersByKey.get("frontdesk") ?? ctx.ownerUserId,
        source: "referral",
        notes: "Demo CRM deal.",
        wonAt: d.won ? new Date(`${ctx.months[8].end}T12:00:00Z`) : null,
        lostAt: d.lost ? new Date(`${ctx.months[7].end}T12:00:00Z`) : null,
        lostReason: d.lost ? "Chose a beachfront venue in San Vicente (mock)" : null,
      })
      .returning();
    await db.insert(dealActivity).values([
      {
        dealId: dealRow.id,
        userId: ctx.usersByKey.get("frontdesk") ?? ctx.ownerUserId,
        type: "call",
        content: "Intro call — discussed dates, headcount and budget (demo).",
        completedAt: new Date(`${addDays(ctx.anchorDate, -9)}T10:00:00Z`),
      },
      {
        dealId: dealRow.id,
        userId: ctx.usersByKey.get("manager") ?? ctx.ownerUserId,
        type: "task",
        content: "Send the updated group-rates sheet.",
        scheduledAt: new Date(`${addDays(ctx.anchorDate, 3)}T09:00:00Z`),
      },
    ]);
    bump(ctx, "deals");
  }

  // ── Approval workflows + live requests ──────────────────────────────────
  const wfDefs: { name: string; entity: "bill" | "invoice" | "expense" | "purchase_order"; field: string; value: string }[] = [
    { name: "Bills over ₱20,000 need the GM", entity: "bill", field: "total", value: "2000000" },
    { name: "All invoices reviewed by the GM", entity: "invoice", field: "total", value: "0" },
    { name: "Expense claims to the GM", entity: "expense", field: "totalAmount", value: "0" },
  ];
  const wfIds = new Map<string, string>();
  const stepIdByWf = new Map<string, string>();
  for (const wf of wfDefs) {
    const [row] = await db
      .insert(approvalWorkflow)
      .values({
        organizationId: ctx.orgId,
        name: wf.name,
        entityType: wf.entity,
        conditions: [{ field: wf.field, operator: ">", value: wf.value }],
        isActive: true,
      })
      .returning();
    wfIds.set(wf.entity, row.id);
    if (managerMember) {
      const [step] = await db.insert(approvalWorkflowStep).values({ workflowId: row.id, stepOrder: 1, approverId: managerMember, isRequired: true }).returning();
      stepIdByWf.set(wf.entity, step.id);
    }
  }
  const bookkeeperMember = ctx.membersByKey.get("bookkeeper");
  const requests: { entity: "bill" | "invoice" | "expense"; entityId?: string; status: "pending" | "approved" | "rejected" }[] = [
    { entity: "bill", entityId: refs.pendingBill, status: "pending" },
    { entity: "invoice", entityId: refs.pendingInvoice, status: "pending" },
    { entity: "expense", entityId: refs.submittedExpense, status: "pending" },
    { entity: "bill", entityId: refs.cycleBill, status: "approved" },
  ];
  for (const r of requests) {
    if (!r.entityId || !bookkeeperMember) continue;
    const [req] = await db
      .insert(approvalRequest)
      .values({
        organizationId: ctx.orgId,
        workflowId: wfIds.get(r.entity)!,
        entityType: r.entity,
        entityId: r.entityId,
        status: r.status,
        currentStepOrder: 1,
        requestedById: bookkeeperMember,
      })
      .returning();
    if (r.status === "approved" && managerMember && stepIdByWf.get(r.entity)) {
      await db.insert(approvalAction).values({
        requestId: req.id,
        stepId: stepIdByWf.get(r.entity)!,
        userId: managerMember,
        action: "approve",
        comment: "Matches the GRN and the PO prices. Approved (demo).",
      });
    }
    bump(ctx, "approvalRequests");
  }

  // ── Tags on a few entities ──────────────────────────────────────────────
  const tagDefs = [
    { name: "VIP channel", color: "#f59e0b" },
    { name: "Peak season", color: "#ef4444" },
    { name: "Needs follow-up", color: "#3b82f6" },
  ];
  const tagRows: string[] = [];
  for (const t of tagDefs) {
    const [row] = await db.insert(tag).values({ organizationId: ctx.orgId, name: t.name, color: t.color }).returning();
    tagRows.push(row.id);
  }
  const bookingContact = ctx.contacts.get("booking-com");
  if (bookingContact) {
    await db.insert(entityTag).values({ tagId: tagRows[0], entityType: "contact", entityId: bookingContact });
  }
  if (refs.overdueInvoice) {
    await db.insert(entityTag).values({ tagId: tagRows[2], entityType: "invoice", entityId: refs.overdueInvoice });
  }
}

// ---------------------------------------------------------------------------
// Banking demo data, budgets, schedules and back-office settings
// ---------------------------------------------------------------------------

async function seedBankingAndSettings(ctx: CafeMotoCtx, refs: OpsRefs): Promise<{ portalLinks: { contact: string; token: string }[] }> {
  const portalLinks: { contact: string; token: string }[] = [];

  // ── Bank import profiles + statement imports + transactions ─────────────
  const bankCurrent = ctx.bankAccounts.get("bank-current")!;
  const gcash = ctx.bankAccounts.get("gcash")!;
  await db.insert(bankImportProfile).values({
    bankAccountId: bankCurrent.id,
    dateFormat: "MM/DD/YYYY",
    decimalSeparator: ".",
    thousandSeparator: ",",
    timezone: "Asia/Manila",
    debitIsNegative: true,
    encoding: "utf-8",
    csvDelimiter: ",",
  });

  const openingBalance = CAFE_MOTO_OPENING.bankCurrentCents;
  let running = openingBalance;
  for (let mi = 0; mi < ctx.months.length; mi++) {
    const month = ctx.months[mi];
    const season = CAFE_MOTO_SEASONAL[month.month] ?? 1;
    const lines: { day: number; desc: string; amount: number; payee?: string }[] = [
      { day: 8, desc: "BOOKING.COM PAYOUT (DEMO STATEMENT)", amount: Math.round(P(92000) * season), payee: "Booking.com" },
      { day: 11, desc: "CARD SETTLEMENT BATCH (DEMO)", amount: Math.round(P(115000) * season) },
      { day: 12, desc: "TRANSFER FROM GCASH WALLET (DEMO)", amount: P(80000) },
      { day: 5, desc: "RENT — JOAQUIN S. Ferrer (MOCK)", amount: -P(85000), payee: "Joaquin S. Ferrer" },
      { day: 15, desc: "PALECO ELECTRIC BILL (DEMO)", amount: -Math.round(P(66400) * season), payee: "PALECO" },
      { day: 20, desc: "SUPPLIER PAYMENTS (DEMO BATCH)", amount: -Math.round(P(98000) * season) },
      { day: 28, desc: "PAYROLL DISBURSEMENT (DEMO)", amount: -P(232000) },
      { day: 5, desc: "LOAN AUTO-DEBIT (DEMO)", amount: -P(51231) },
    ];
    const monthStartBalance = running;
    const txRows: (typeof bankTransaction.$inferInsert)[] = [];
    for (const l of lines) {
      const date = dateStr(month.year, month.month, l.day);
      if (date > ctx.anchorDate) continue;
      running += l.amount;
      txRows.push({
        bankAccountId: bankCurrent.id,
        date,
        description: l.desc,
        amount: l.amount,
        balance: running,
        status: mi < ctx.months.length - 2 ? "reconciled" : "unreconciled",
        sourceType: "statement_import",
        payee: l.payee ?? null,
        externalTransactionId: `DEMO-STMT-${month.key}-${l.day}-${Math.abs(l.amount)}`,
      });
    }
    const [imp] = await db
      .insert(bankStatementImport)
      .values({
        organizationId: ctx.orgId,
        bankAccountId: bankCurrent.id,
        format: "csv",
        fileName: `bdo-statement-${month.key}-DEMO.csv`,
        contentHash: createHash("sha256").update(`demo-${ctx.orgId}-${month.key}`).digest("hex"),
        status: "completed",
        accountIdentifier: "****0100",
        statementCurrency: "PHP",
        statementStartDate: month.start,
        statementEndDate: month.index === ctx.months.length - 1 ? ctx.anchorDate : month.end,
        openingBalance: monthStartBalance,
        closingBalance: running,
        importedCount: txRows.length,
        metadata: { demo: true, note: "Generated statement lines — illustrative, for reconciliation practice." },
      })
      .returning();
    for (const r of txRows) r.importId = imp.id;
    if (txRows.length) await db.insert(bankTransaction).values(txRows);
    bump(ctx, "bankTransactions", txRows.length);

    if (mi < ctx.months.length - 2) {
      const [rec] = await db
        .insert(bankReconciliation)
        .values({
          bankAccountId: bankCurrent.id,
          startDate: month.start,
          endDate: month.end,
          startBalance: monthStartBalance,
          endBalance: running,
          status: "completed",
        })
        .returning();
      await db
        .update(bankTransaction)
        .set({ reconciliationId: rec.id })
        .where(and(eq(bankTransaction.bankAccountId, bankCurrent.id), eq(bankTransaction.importId, imp.id)));
      bump(ctx, "bankReconciliations");
    }
  }
  // One in-progress reconciliation for the latest completed month.
  const lastFull = ctx.months[ctx.months.length - 2];
  await db.insert(bankReconciliation).values({
    bankAccountId: bankCurrent.id,
    startDate: lastFull.start,
    endDate: lastFull.end,
    startBalance: running,
    endBalance: running,
    status: "in_progress",
  });
  await db.update(bankAccount).set({ balance: running }).where(eq(bankAccount.id, bankCurrent.id));

  // GCash wallet lines (current month) incl. an excluded duplicate and a
  // wallet→bank transfer pair that also posts to the GL.
  const current = ctx.months[ctx.months.length - 1];
  const gDay = (n: number) => dateStr(current.year, current.month, Math.min(n, Number(ctx.anchorDate.slice(8, 10))));
  const transferGroup = randomUUID();
  const transferEntry = await postJournal(ctx, {
    date: gDay(6),
    description: "Wallet sweep — GCash to bank current account",
    sourceType: "transfer",
    reference: "SWEEP-GCASH",
    legs: [
      { code: "1100", debit: P(50000), description: "To bank current" },
      { code: "1120", credit: P(50000), description: "From GCash wallet" },
    ],
  });
  await db.insert(bankTransaction).values([
    {
      bankAccountId: gcash.id,
      date: gDay(4),
      description: "GCash QRPH collections — café counter (DEMO)",
      amount: P(86400),
      balance: CAFE_MOTO_OPENING.gcashCents + P(86400),
      status: "unreconciled",
      sourceType: "statement_import",
    },
    {
      bankAccountId: gcash.id,
      date: gDay(5),
      description: "GCash QRPH collections — café counter (DEMO DUPLICATE IMPORT)",
      amount: P(86400),
      status: "excluded",
      sourceType: "statement_import",
    },
    {
      bankAccountId: gcash.id,
      date: gDay(6),
      description: "Transfer to bank (wallet sweep)",
      amount: -P(50000),
      status: "reconciled",
      sourceType: "manual",
      journalEntryId: transferEntry,
      transferGroupId: transferGroup,
    },
    {
      bankAccountId: bankCurrent.id,
      date: gDay(6),
      description: "Transfer from GCash wallet (sweep)",
      amount: P(50000),
      status: "reconciled",
      sourceType: "manual",
      journalEntryId: transferEntry,
      transferGroupId: transferGroup,
    },
  ]);
  bump(ctx, "bankTransactions", 4);

  // Bank rules tuned to Philippine descriptions.
  const rules: { name: string; match: string; accountCode: string; contactKey?: string; priority: number }[] = [
    { name: "PALECO electricity", match: "PALECO", accountCode: "5210", contactKey: "PALECO", priority: 90 },
    { name: "PLDT fibre", match: "PLDT", accountCode: "5230", contactKey: "PLDT", priority: 90 },
    { name: "OTA payouts to room revenue", match: "BOOKING.COM", accountCode: "4000", contactKey: "booking-com", priority: 80 },
    { name: "Payroll disbursements", match: "PAYROLL", accountCode: "5100", priority: 70 },
    { name: "GCash QRPH collections", match: "QRPH", accountCode: "4020", priority: 60 },
  ];
  for (const r of rules) {
    await db.insert(bankRule).values({
      organizationId: ctx.orgId,
      name: r.name,
      priority: r.priority,
      matchField: "description",
      matchType: "contains",
      matchValue: r.match,
      conditions: [{ field: "description", op: "contains", value: r.match }],
      accountId: ctx.accounts.get(r.accountCode) ?? null,
      contactId: r.contactKey ? ctx.contacts.get(r.contactKey) ?? null : null,
      taxRateId: ctx.taxRateIds.vat,
      autoReconcile: false,
      isActive: true,
    });
  }
  bump(ctx, "bankRules", rules.length);

  // ── Budget for the anchor fiscal year ────────────────────────────────────
  const anchorYear = Number(ctx.anchorDate.slice(0, 4));
  const fyId = ctx.fiscalYears.get(anchorYear);
  if (fyId) {
    const [bud] = await db
      .insert(budget)
      .values({ organizationId: ctx.orgId, name: `Operating Budget FY ${anchorYear} (demo)`, fiscalYearId: fyId, startDate: `${anchorYear}-01-01`, endDate: `${anchorYear}-12-31`, periodType: "monthly", varianceThresholdPct: 100 })
      .returning();
    const budgetLines: { code: string; monthly: number }[] = [
      { code: "4000", monthly: P(405000) },
      { code: "4020", monthly: P(430000) },
      { code: "4021", monthly: P(98000) },
      { code: "4030", monthly: P(145000) },
      { code: "4080", monthly: P(42000) },
      { code: "5000", monthly: P(205000) },
      { code: "5100", monthly: P(270000) },
      { code: "5200", monthly: P(85000) },
      { code: "5210", monthly: P(68000) },
      { code: "5600", monthly: P(31000) },
    ];
    for (const bl of budgetLines) {
      const accountId = ctx.accounts.get(bl.code);
      if (!accountId) continue;
      const [line] = await db.insert(budgetLine).values({ budgetId: bud.id, accountId, total: bl.monthly * 12 }).returning();
      for (let p = 1; p <= 12; p++) {
        const lastDay = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][p - 1];
        await db.insert(budgetPeriod).values({
          budgetLineId: line.id,
          label: `${anchorYear}-${pad2(p)}`,
          startDate: `${anchorYear}-${pad2(p)}-01`,
          endDate: `${anchorYear}-${pad2(p)}-${pad2(lastDay)}`,
          amount: Math.round(bl.monthly * (CAFE_MOTO_SEASONAL[p] ?? 1)),
          sortOrder: p,
        });
      }
    }
    bump(ctx, "budgets");
  }

  // ── Accrual & revenue schedules ──────────────────────────────────────────
  const [insSchedule] = await db
    .insert(accrualSchedule)
    .values({
      organizationId: ctx.orgId,
      totalAmount: CAFE_MOTO_OPENING.prepaidInsuranceCents,
      startDate: ctx.months[0].start,
      endDate: dateStr(ctx.months[0].year + 1, ctx.months[0].month, 1),
      periods: 12,
      accountId: ctx.accounts.get("5400")!,
      reverseAccountId: ctx.accounts.get("1400")!,
      description: "Annual fire/property insurance — prepaid release (mirrors the monthly journals)",
      status: "active",
      createdBy: ctx.ownerUserId,
    })
    .returning();
  for (let i = 0; i < 12; i++) {
    const month = ctx.months[Math.min(i, ctx.months.length - 1)];
    await db.insert(accrualEntry).values({
      scheduleId: insSchedule.id,
      periodDate: i < ctx.months.length - 1 ? month.end : addDays(ctx.anchorDate, 20 * (i - ctx.months.length + 2)),
      amount: Math.round(CAFE_MOTO_OPENING.prepaidInsuranceCents / 12),
      posted: i < ctx.months.length - 1,
      sortOrder: i,
    });
  }
  const [thirteenth] = await db
    .insert(accrualSchedule)
    .values({
      organizationId: ctx.orgId,
      totalAmount: P(268800),
      startDate: `${anchorYear}-01-01`,
      endDate: `${anchorYear}-12-31`,
      periods: 12,
      accountId: ctx.accounts.get("5100")!,
      reverseAccountId: ctx.accounts.get("2310")!,
      description: "13th-month pay accrual — 1/12 of annual basic payroll per month (demo estimate)",
      status: "active",
      createdBy: ctx.ownerUserId,
    })
    .returning();
  for (let i = 0; i < 12; i++) {
    const inWindow = ctx.months.some((mm) => mm.year === anchorYear && mm.month === i + 1 && mm.index < ctx.months.length - 1);
    await db.insert(accrualEntry).values({
      scheduleId: thirteenth.id,
      periodDate: dateStr(anchorYear, i + 1, 28),
      amount: Math.round(P(268800) / 12),
      posted: inWindow,
      sortOrder: i,
    });
  }
  bump(ctx, "accrualSchedules", 2);

  if (refs.depositInvoice) {
    const [sched] = await db
      .insert(revenueSchedule)
      .values({
        organizationId: ctx.orgId,
        invoiceId: refs.depositInvoice,
        totalAmount: P(13000),
        recognizedAmount: 0,
        startDate: addDays(ctx.anchorDate, 10),
        endDate: addDays(ctx.anchorDate, 40),
        method: "on_completion",
        status: "active",
        deferredRevenueAccountId: ctx.accounts.get("2400") ?? null,
        revenueAccountId: ctx.accounts.get("4000") ?? null,
        createdBy: ctx.ownerUserId,
      })
      .returning();
    await db.insert(revenueEntry).values({
      scheduleId: sched.id,
      periodDate: addDays(ctx.anchorDate, 40),
      amount: P(13000),
      recognized: false,
      sortOrder: 0,
    });
    bump(ctx, "revenueSchedules");
  }

  // ── Recurring templates ──────────────────────────────────────────────────
  const templates: {
    name: string;
    type: string;
    contactKey?: string;
    frequency: "monthly" | "quarterly" | "annual" | "weekly";
    status: "active" | "paused" | "completed";
    lines: { description: string; qty: number; price: number; accountCode: string; debit?: number; credit?: number }[];
    occurrences: number;
  }[] = [
    { name: "Rent — North Highway property", type: "bill", contactKey: "landlord", frequency: "monthly", status: "active", occurrences: 7, lines: [{ description: "Monthly rent", qty: 1, price: CAFE_MOTO_OPENING.monthlyRentCents, accountCode: "5200" }] },
    { name: "Accounting retainer", type: "bill", contactKey: "accounting-firm", frequency: "monthly", status: "active", occurrences: 10, lines: [{ description: "Monthly accounting & BIR filing retainer", qty: 1, price: P(12000), accountCode: "5720" }] },
    { name: "PLDT fibre internet", type: "bill", contactKey: "PLDT", frequency: "monthly", status: "active", occurrences: 10, lines: [{ description: "Business fibre plan", qty: 1, price: P(6299), accountCode: "5230" }] },
    { name: "Riders club monthly meetup", type: "invoice", contactKey: "riders-club", frequency: "monthly", status: "active", occurrences: 4, lines: [{ description: "Monthly meetup catering (25 heads)", qty: 25, price: P(550), accountCode: "4080" }] },
    { name: "Depreciation (journal template)", type: "journal", frequency: "monthly", status: "paused", occurrences: 0, lines: [
      { description: "Kitchen depreciation", qty: 1, price: 0, accountCode: "5530", debit: P(16000) },
      { description: "Accumulated depreciation — kitchen", qty: 1, price: 0, accountCode: "1720", credit: P(16000) },
    ] },
    { name: "Old POS support contract (ended)", type: "bill", contactKey: "supermarket", frequency: "quarterly", status: "completed", occurrences: 4, lines: [{ description: "POS support (legacy contract)", qty: 1, price: P(4500), accountCode: "5300" }] },
  ];
  for (const t of templates) {
    const nextMonth = addDays(ctx.months[ctx.months.length - 1].end, 1);
    const [row] = await db
      .insert(recurringTemplate)
      .values({
        organizationId: ctx.orgId,
        name: t.name,
        type: t.type,
        contactId: t.contactKey ? ctx.contacts.get(t.contactKey) ?? null : null,
        frequency: t.frequency,
        startDate: ctx.months[0].start,
        nextRunDate: nextMonth,
        lastRunDate: t.occurrences > 0 ? ctx.months[ctx.months.length - 2].start : null,
        occurrencesGenerated: t.occurrences,
        status: t.status,
        currencyCode: "PHP",
        createdBy: ctx.ownerUserId,
      })
      .returning();
    await db.insert(recurringTemplateLine).values(
      t.lines.map((l, i) => ({
        templateId: row.id,
        description: l.description,
        quantity: l.qty * 100,
        unitPrice: l.price,
        accountId: ctx.accounts.get(l.accountCode) ?? null,
        taxRateId: t.type === "journal" ? null : ctx.taxRateIds.vat,
        debitAmount: l.debit ?? 0,
        creditAmount: l.credit ?? 0,
        sortOrder: i,
      }))
    );
    bump(ctx, "recurringTemplates");
  }

  // ── Scheduled payments + a payment batch from today's open bills ────────
  const openBills = await db
    .select({ id: bill.id, amountDue: bill.amountDue, contactId: bill.contactId })
    .from(bill)
    .where(and(eq(bill.organizationId, ctx.orgId), eq(bill.status, "received")))
    .limit(3);
  if (openBills.length) {
    const total = openBills.reduce((s, b) => s + b.amountDue, 0);
    const [batch] = await db
      .insert(paymentBatch)
      .values({
        organizationId: ctx.orgId,
        name: `Supplier pay run — ${current.label} (draft)`,
        status: "draft",
        totalAmount: total,
        currencyCode: "PHP",
        paymentCount: openBills.length,
      })
      .returning();
    for (const b of openBills) {
      await db.insert(paymentBatchItem).values({ batchId: batch.id, billId: b.id, amount: b.amountDue });
      await db.insert(scheduledPayment).values({
        organizationId: ctx.orgId,
        billId: b.id,
        contactId: b.contactId,
        amount: b.amountDue,
        currencyCode: "PHP",
        scheduledDate: addDays(ctx.anchorDate, 4),
        status: "pending",
        notes: "Scheduled in the next supplier pay run (demo).",
      });
    }
    bump(ctx, "paymentBatches");
    bump(ctx, "scheduledPayments", openBills.length);
  }

  // ── Documents, folders, templates, attachments ───────────────────────────
  const folders: Record<string, string> = {};
  for (const name of ["BIR & Permits", "Supplier Documents", "HR & Payroll", "Menus & Marketing"]) {
    const [row] = await db.insert(documentFolder).values({ organizationId: ctx.orgId, name }).returning();
    folders[name] = row.id;
  }
  const docs: { folder: string; file: string; key: string; size: number; entityType?: string; entityId?: string | null }[] = [
    { folder: "BIR & Permits", file: "BIR Form 2303 — Certificate of Registration (MOCK).pdf", key: "demo/100-cafe-moto/bir-form-2303-MOCK.pdf", size: 184320 },
    { folder: "BIR & Permits", file: "Business Permit — Puerto Princesa (MOCK).pdf", key: "demo/100-cafe-moto/business-permit-MOCK.pdf", size: 96210 },
    { folder: "BIR & Permits", file: "Contract of Lease — North National Highway (MOCK).pdf", key: "demo/100-cafe-moto/lease-MOCK.pdf", size: 412000 },
    { folder: "Supplier Documents", file: "Beverage Distributor Price List (MOCK).xlsx", key: "demo/100-cafe-moto/beverage-pricelist-MOCK.xlsx", size: 48200 },
    { folder: "Supplier Documents", file: "Loan Agreement — Renovation & Equipment (MOCK).pdf", key: "demo/100-cafe-moto/loan-agreement-MOCK.pdf", size: 288000 },
    { folder: "HR & Payroll", file: "Staff Handbook & House Rules (MOCK).pdf", key: "demo/100-cafe-moto/staff-handbook-MOCK.pdf", size: 512300 },
    { folder: "Menus & Marketing", file: "Menu — Print Ready (MOCK).pdf", key: "demo/100-cafe-moto/menu-MOCK.pdf", size: 1240000 },
  ];
  const docIds: string[] = [];
  for (const d of docs) {
    const [row] = await db
      .insert(document)
      .values({
        organizationId: ctx.orgId,
        folderId: folders[d.folder] ?? null,
        fileName: d.file,
        fileKey: d.key,
        fileSize: d.size,
        mimeType: d.file.endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
        entityType: d.entityType ?? null,
        entityId: d.entityId ?? null,
        uploadedBy: ctx.usersByKey.get("bookkeeper") ?? ctx.ownerUserId,
      })
      .returning();
    docIds.push(row.id);
  }
  bump(ctx, "documents", docs.length);

  const templatesDocs: { name: string; type: "invoice" | "quote" | "receipt" | "purchase_order"; color: string; logoText: string; footer: string }[] = [
    { name: "Cafe Moto Invoice — with ₱500 deposit note", type: "invoice", color: "#b45309", logoText: "100% CAFE MOTO", footer: "Thank you for staying with us! Check-out is before 11:00 AM; the ₱500 key deposit is refundable on card return." },
    { name: "Cafe Moto Quotation — events", type: "quote", color: "#0f766e", logoText: "100% CAFE MOTO EVENTS", footer: "Quotation valid for 14 days. 50% down-payment confirms the booking." },
    { name: "Cafe Moto Official Receipt", type: "receipt", color: "#b45309", logoText: "100% CAFE MOTO", footer: "This document is not valid for claiming input taxes (demo template)." },
    { name: "Cafe Moto Purchase Order", type: "purchase_order", color: "#334155", logoText: "100% CAFE MOTO — PURCHASING", footer: "Please quote the PO number on your sales invoice." },
  ];
  for (const t of templatesDocs) {
    await db.insert(documentTemplate).values({
      organizationId: ctx.orgId,
      name: t.name,
      type: t.type,
      isDefault: true,
      accentColor: t.color,
      headerHtml: `<h1 style="color: ${t.color};">${t.logoText}</h1>`,
      footerHtml: `<p>${t.footer}</p>`,
      showTaxBreakdown: true,
      showPaymentTerms: t.type !== "receipt",
      notes: "Demo template — check 'Download PDF' on any document to see it rendered.",
    });
  }
  bump(ctx, "documentTemplates", templatesDocs.length);

  if (refs.ewtInvoice) {
    await db.insert(attachment).values({
      organizationId: ctx.orgId,
      entityType: "invoice",
      entityId: refs.ewtInvoice,
      fileName: "BIR Form 2307 — expected from buyer (MOCK note).pdf",
      fileKey: "demo/100-cafe-moto/form-2307-MOCK.pdf",
      fileSize: 64000,
      mimeType: "application/pdf",
      uploadedBy: ctx.usersByKey.get("bookkeeper") ?? ctx.ownerUserId,
    });
    bump(ctx, "attachments");
  }

  // ── Advisor access, invitations, portal, webhooks ───────────────────────
  const accountantId = ctx.usersByKey.get("accountant");
  if (accountantId) {
    const [access] = await db
      .insert(advisorAccess)
      .values({
        advisorUserId: accountantId,
        organizationId: ctx.orgId,
        role: "accountant",
        isActive: true,
        inviteEmail: "accountant@palawan-books.demo",
        grantedBy: ctx.ownerUserId,
        acceptedAt: new Date(`${ctx.months[1].start}T09:00:00Z`),
      })
      .returning();
    await db.insert(advisorAuditLog).values([
      { advisorAccessId: access.id, action: "view_report", entityType: "report", details: "Reviewed the quarterly VAT working (demo)", ipAddress: "203.0.113.20" },
      { advisorAccessId: access.id, action: "view_report", entityType: "report", details: "Downloaded the Sales Book for the quarter (demo)", ipAddress: "203.0.113.20" },
    ]);
    bump(ctx, "advisorGrants");
  }

  await db.insert(invitation).values([
    {
      organizationId: ctx.orgId,
      email: "new-cashier@palawan-books.demo",
      role: "member",
      status: "pending",
      invitedById: ctx.ownerUserId,
      token: randomBytes(24).toString("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
    },
    {
      organizationId: ctx.orgId,
      email: "reliever@palawan-books.demo",
      role: "member",
      status: "expired",
      invitedById: ctx.ownerUserId,
      token: randomBytes(24).toString("hex"),
      expiresAt: new Date(Date.now() - 3 * 24 * 3600 * 1000),
    },
  ]);
  await db.insert(orgInviteLink).values({
    organizationId: ctx.orgId,
    token: randomBytes(24).toString("hex"),
    defaultRole: "member",
    createdById: ctx.ownerUserId,
    isActive: true,
    maxUses: 5,
  });
  bump(ctx, "invitations", 2);

  for (const key of ["riders-club", "dive-shop"]) {
    const token = randomBytes(32).toString("hex");
    const contactId = ctx.contacts.get(key)!;
    await db.insert(portalAccessToken).values({
      organizationId: ctx.orgId,
      contactId,
      token,
      expiresAt: new Date(Date.now() + 90 * 24 * 3600 * 1000),
    });
    portalLinks.push({ contact: key, token });
  }
  for (const link of portalLinks) {
    const tokenRow = await db.query.portalAccessToken.findFirst({ where: eq(portalAccessToken.token, link.token) });
    if (tokenRow) {
      await db.insert(portalActivityLog).values([
        { tokenId: tokenRow.id, action: "view_statement", ipAddress: "203.0.113.30" },
        { tokenId: tokenRow.id, action: "view_invoices", ipAddress: "203.0.113.30" },
      ]);
    }
  }
  bump(ctx, "portalTokens", portalLinks.length);

  const [hook] = await db
    .insert(webhook)
    .values({
      organizationId: ctx.orgId,
      description: "POS / channel sync (demo endpoint)",
      url: "https://example.com/webhooks/cafe-moto",
      events: ["invoice.created", "payment.received"],
      secret: randomBytes(32).toString("hex"),
      isActive: true,
    })
    .returning();
  await db.insert(webhookDelivery).values([
    {
      webhookId: hook.id,
      event: "invoice.created",
      payload: { demo: true, invoice: refs.ewtInvoice ?? null },
      status: "success",
      responseStatus: 200,
      deliveredAt: new Date(`${ctx.months[6].end}T10:00:00Z`),
      attempts: 1,
    },
    {
      webhookId: hook.id,
      event: "payment.received",
      payload: { demo: true },
      status: "failed",
      responseStatus: 503,
      attempts: 3,
      nextRetryAt: new Date(`${addDays(ctx.anchorDate, -2)}T10:00:00Z`),
    },
  ]);
  bump(ctx, "webhooks");

  // ── Backups, import jobs, consolidation (metadata-only) ─────────────────
  await db.insert(dataBackup).values({
    organizationId: ctx.orgId,
    type: "manual",
    fileKey: "demo/backups/cafe-moto-monthly-export-MOCK.zip",
    sizeBytes: 48200000,
    status: "completed",
    entityCounts: { invoices: ctx.counts.invoices ?? 0, bills: ctx.counts.bills ?? 0, journalEntries: ctx.counts.journalEntries ?? 0 },
    createdBy: ctx.ownerUserId,
    expiresAt: new Date(Date.now() + 3650 * 24 * 3600 * 1000),
  });
  const [bulk] = await db
    .insert(bulkImportJob)
    .values({
      organizationId: ctx.orgId,
      type: "contacts",
      fileName: "cafe-moto-contacts-import (demo).csv",
      status: "completed",
      totalRows: 34,
      processedRows: 34,
      errorRows: 0,
      createdBy: ctx.ownerUserId,
      completedAt: new Date(`${ctx.months[0].start}T08:00:00Z`),
    })
    .returning();
  void bulk;
  const [group] = await db
    .insert(consolidationGroup)
    .values({
      name: "Cafe Moto Group (demo — single entity)",
      presentationCurrency: "PHP",
      parentOrgId: ctx.orgId,
    })
    .returning();
  await db.insert(consolidationGroupMember).values({
    groupId: group.id,
    orgId: ctx.orgId,
    label: "100% Cafe Moto Hostel Bar & Restaurant (100%)",
    functionalCurrency: "PHP",
  });
  await db.insert(consolidationRate).values({
    groupId: group.id,
    currencyCode: "PHP",
    rateType: "closing",
    rate: 1000000,
    periodEndDate: ctx.anchorDate,
    source: "manual",
  });
  bump(ctx, "backups");
  bump(ctx, "bulkImportJobs");

  // ── Documents email logs, reminders, notifications ───────────────────────
  await db.insert(documentEmailLog).values([
    {
      organizationId: ctx.orgId,
      documentType: "invoice",
      documentId: refs.ridersEventInvoice ?? refs.ewtInvoice ?? "",
      recipientEmail: "events@harbourcityriders.example.com",
      subject: "Invoice from 100% Cafe Moto — Anniversary Event",
      status: "sent",
      sentAt: new Date(`${ctx.months[2].end}T09:00:00Z`),
      body: "Please find your invoice attached (demo email log — nothing was actually sent).",
      attachPdf: true,
      sentBy: ctx.ownerUserId,
    },
    {
      organizationId: ctx.orgId,
      documentType: "invoice",
      documentId: refs.overdueInvoice ?? refs.ewtInvoice ?? "",
      recipientEmail: "Liam.oconnor@example.com",
      subject: "Reminder: outstanding folio balance",
      status: "failed",
      errorMessage: "SMTP not configured in this demo environment (sample log row)",
      body: "Gentle reminder about your outstanding balance (demo email log).",
      attachPdf: true,
      sentBy: ctx.ownerUserId,
    },
  ].filter((row) => row.documentId !== ""));

  const ruleDefs: { name: string; trigger: "before_due" | "on_due" | "after_due"; days: number }[] = [
    { name: "Gentle nudge, 3 days before due", trigger: "before_due", days: 3 },
    { name: "Due today", trigger: "on_due", days: 0 },
    { name: "Overdue — 7 days", trigger: "after_due", days: 7 },
  ];
  const ruleRows: string[] = [];
  for (const r of ruleDefs) {
    const [row] = await db
      .insert(reminderRule)
      .values({
        organizationId: ctx.orgId,
        name: r.name,
        documentType: "invoice",
        triggerType: r.trigger,
        triggerDays: r.days,
        subjectTemplate: "Payment reminder — 100% Cafe Moto",
        bodyTemplate: "Hello! This is a friendly reminder about your outstanding balance with 100% Cafe Moto Hostel Bar & Restaurant (demo template).",
        recipientType: "contact_email",
        enabled: true,
      })
      .returning();
    ruleRows.push(row.id);
  }
  if (refs.overdueInvoice) {
    await db.insert(reminderLog).values([
      {
        organizationId: ctx.orgId,
        reminderRuleId: ruleRows[2],
        documentType: "invoice",
        documentId: refs.overdueInvoice,
        recipientEmail: "Liam.oconnor@example.com",
        subject: "Your Cafe Moto folio is 7 days overdue",
        status: "sent",
        sentAt: new Date(`${ctx.months[8].end}T09:00:00Z`),
      },
      {
        organizationId: ctx.orgId,
        reminderRuleId: ruleRows[1],
        documentType: "invoice",
        documentId: refs.overdueInvoice,
        recipientEmail: "Liam.oconnor@example.com",
        subject: "Your Cafe Moto folio is due today",
        status: "failed",
        errorMessage: "SMTP not configured in this demo environment (sample log row)",
      },
    ]);
  }
  bump(ctx, "reminderRules", ruleDefs.length);

  const notifications: { userKey: string; type: "invoice_overdue" | "payment_received" | "inventory_low" | "payroll_due" | "approval_needed" | "system_alert"; title: string; body: string; entityType?: string; entityId?: string; read?: boolean }[] = [
    { userKey: "owner", type: "invoice_overdue", title: "Guest folio overdue", body: "Liam O'Connor's extended-stay invoice is past due.", entityType: "invoice", entityId: refs.overdueInvoice },
    { userKey: "owner", type: "approval_needed", title: "Bill awaiting approval", body: "The linen restock bill needs the GM's approval.", entityType: "bill", entityId: refs.pendingBill },
    { userKey: "owner", type: "inventory_low", title: "Low stock: Tequila Blanco 750ml", body: "2 bottles on hand (reorder point 3).", entityType: "inventory_item" },
    { userKey: "owner", type: "inventory_low", title: "Low stock: Shrimp — Suahe", body: "3 kg on hand (reorder point 8 kg).", entityType: "inventory_item" },
    { userKey: "owner", type: "payroll_due", title: "Draft payroll ready for approval", body: "This month's payroll run is waiting in Payroll → Runs.", entityType: "payroll_run" },
    { userKey: "owner", type: "payment_received", title: "OTA payout received", body: "A channel payout landed in the current account.", read: true },
    { userKey: "manager", type: "approval_needed", title: "Expense claim submitted", body: "City Hall permit run (₱780) awaits your decision.", entityType: "expense", entityId: refs.submittedExpense },
    { userKey: "bookkeeper", type: "system_alert", title: "Quarter-end VAT check", body: "Run the 2550Q working from Reports → BIR before the 25th.", read: true },
  ];
  const notifIds: string[] = [];
  for (const n of notifications) {
    const [row] = await db
      .insert(notification)
      .values({
        organizationId: ctx.orgId,
        userId: ctx.usersByKey.get(n.userKey) ?? ctx.ownerUserId,
        type: n.type,
        title: n.title,
        body: n.body,
        entityType: n.entityType ?? null,
        entityId: n.entityId ?? null,
        channel: "in_app",
        readAt: n.read ? new Date() : null,
      })
      .returning();
    notifIds.push(row.id);
  }
  const prefTypes = ["invoice_overdue", "inventory_low", "approval_needed", "payroll_due"] as const;
  for (const t of prefTypes) {
    await db.insert(notificationPreference).values({
      organizationId: ctx.orgId,
      userId: ctx.ownerUserId,
      type: t,
      channel: "in_app",
      enabled: true,
      digestIntervalMinutes: 0,
    });
    const bookkeeperId = ctx.usersByKey.get("bookkeeper");
    if (bookkeeperId) {
      await db.insert(notificationPreference).values({
        organizationId: ctx.orgId,
        userId: bookkeeperId,
        type: t,
        channel: "email",
        enabled: true,
        digestIntervalMinutes: 60,
      });
    }
  }
  if (notifIds[0]) {
    await db.insert(notificationDigestQueue).values({
      organizationId: ctx.orgId,
      userId: ctx.usersByKey.get("bookkeeper") ?? ctx.ownerUserId,
      notificationId: notifIds[0],
    });
  }
  bump(ctx, "notifications", notifications.length);

  // ── Saved reports, schedules, dashboard layout, login/audit history ─────
  const [report1] = await db
    .insert(savedReport)
    .values({
      organizationId: ctx.orgId,
      name: "F&B margin by cost centre (demo)",
      description: "Restaurant vs bar vs coffee gross margin for the weekly owners' huddle.",
      config: {
        dataSource: "journal_lines",
        filters: [{ field: "account_code", operator: "in", value: "4020,4021,4030,5000,5010,5020" }],
        groupBy: ["cost_center"],
        columns: ["revenue", "cogs", "margin"],
        chartType: "bar",
      },
    })
    .returning();
  await db.insert(reportSchedule).values({
    organizationId: ctx.orgId,
    savedReportId: report1.id,
    frequency: "weekly",
    format: "pdf",
    recipients: ["manager@palawan-books.demo"],
    dayOfWeek: 1,
    timeOfDay: "08:00",
    timezone: "Asia/Manila",
    isActive: true,
    lastRunStatus: "skipped — email is not configured in the demo environment",
  });
  await db.insert(savedReport).values({
    organizationId: ctx.orgId,
    name: "OTA channel mix (demo)",
    description: "Room revenue and commissions by channel.",
    config: {
      dataSource: "invoices",
      filters: [{ field: "account_code", operator: "=", value: "4000" }],
      groupBy: ["contact"],
      columns: ["gross", "commission", "net"],
      chartType: "pie",
    },
  });
  bump(ctx, "savedReports", 2);

  await db.insert(dashboardLayout).values({
    organizationId: ctx.orgId,
    userId: ctx.ownerUserId,
    name: "Owner overview (demo)",
    isDefault: true,
    layout: [
      { widgetType: "cash-flow", x: 0, y: 0, w: 6, h: 3 },
      { widgetType: "profit-loss", x: 6, y: 0, w: 6, h: 3 },
      { widgetType: "invoices-aging", x: 0, y: 3, w: 6, h: 3 },
      { widgetType: "low-stock", x: 6, y: 3, w: 6, h: 3 },
    ],
  });

  // Only successful sign-ins are recorded by this table (IP/UA are hashed).
  await db.insert(loginHistory).values([
    { userId: ctx.ownerUserId, ipHash: createHash("sha256").update("203.0.113.5").digest("hex"), userAgentHash: createHash("sha256").update("Mozilla/5.0 (demo)").digest("hex"), displayLabel: "Chrome on Windows (demo)", provider: "credentials", alerted: false },
    { userId: ctx.usersByKey.get("manager") ?? ctx.ownerUserId, ipHash: createHash("sha256").update("203.0.113.6").digest("hex"), userAgentHash: createHash("sha256").update("Mozilla/5.0 (demo) Safari").digest("hex"), displayLabel: "Safari on iPhone (demo)", provider: "credentials", alerted: false },
    { userId: ctx.usersByKey.get("bookkeeper") ?? ctx.ownerUserId, ipHash: createHash("sha256").update("203.0.113.7").digest("hex"), userAgentHash: createHash("sha256").update("Mozilla/5.0 (demo) Edge").digest("hex"), displayLabel: "Edge on Windows (demo)", provider: "credentials", alerted: false },
  ]);
  await db.insert(auditLog).values([
    { organizationId: ctx.orgId, userId: ctx.ownerUserId, action: "update", entityType: "organization", entityId: ctx.orgId, changes: { demo: true, note: "Business profile completed during demo setup" }, ipAddress: "203.0.113.5", userAgent: "cafe-moto demo seeder" },
    { organizationId: ctx.orgId, userId: ctx.usersByKey.get("bookkeeper") ?? ctx.ownerUserId, action: "create", entityType: "bill", entityId: refs.pendingBill ?? ctx.orgId, changes: { demo: true }, ipAddress: "203.0.113.7", userAgent: "cafe-moto demo seeder" },
  ]);
  bump(ctx, "loginHistoryRows", 3);

  // ── Tax periods + 2550Q return lines from the demo working totals ──────
  const phProfile = COUNTRY_TAX_PROFILES["PH"];
  const quarters = [...ctx.taxByQuarter.keys()].sort();
  for (const qKey of quarters) {
    const [yrStr, qStr] = qKey.split("-Q");
    const yr = Number(yrStr);
    const q = Number(qStr);
    const startMonth = (q - 1) * 3 + 1;
    const start = dateStr(yr, startMonth, 1);
    const end = dateStr(yr, startMonth + 2, [31, 30, 30, 31][q - 1]);
    const totals = ctx.taxByQuarter.get(qKey)!;
    const net = totals.outputVat - totals.inputVat;
    const filed = addDays(end, 25) <= ctx.anchorDate;
    const [period] = await db
      .insert(taxPeriod)
      .values({
        organizationId: ctx.orgId,
        name: `${qKey} VAT (2550Q)`,
        startDate: start,
        endDate: end,
        type: "quarterly",
        status: filed ? "filed" : "open",
        filedAt: filed ? new Date(`${addDays(end, 25)}T09:00:00Z`) : null,
        filedReference: filed ? `MOCK-2550Q-${qKey}` : null,
      })
      .returning();
    const byCode: Record<string, number> = {
      "12A": totals.vatableSalesNet,
      "12B": totals.outputVat,
      "13A": totals.zeroRatedSales,
      "14A": totals.exemptSales,
      "15": totals.vatableSalesNet + totals.zeroRatedSales + totals.exemptSales,
      "16": totals.outputVat,
      "17": totals.inputVat,
      "25": totals.inputVat,
      "26": net,
      "28": net,
    };
    if (phProfile) {
      for (let i = 0; i < phProfile.returnBoxes.length; i++) {
        const line = phProfile.returnBoxes[i];
        await db.insert(taxReturnLine).values({
          taxPeriodId: period.id,
          boxNumber: line.box,
          label: line.label,
          amount: byCode[line.box] ?? 0,
          isCalculated: true,
          sourceDescription: "Demo 2550Q working totals accumulated while seeding",
          sortOrder: i,
        });
      }
    }
    bump(ctx, "taxPeriods");
  }

  return { portalLinks };
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------

export async function seedCafeMotoPeople(
  ctx: CafeMotoCtx,
  refs: OpsRefs
): Promise<{ portalLinks: { contact: string; token: string }[] }> {
  const employees = await seedEmployees(ctx);
  ctx.log(`Employees, payroll settings, shifts and leave (${employees.length} people)`);
  await seedPayrollRuns(ctx, employees);
  ctx.log("Payroll runs, remittances, contractors and comp review posted");
  await seedProjectsAndCrm(ctx, refs, employees);
  ctx.log("Projects, CRM, approvals and tags created");
  const out = await seedBankingAndSettings(ctx, refs);
  ctx.log("Banking demo data, budgets, documents, notifications and tax periods created");
  void quarterKeyOf;
  void nextDocNumber;
  return out;
}

