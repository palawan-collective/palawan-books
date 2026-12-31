import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { wrapTool } from "@/lib/mcp/errors";
import type { AuthContext } from "@/lib/api/auth-context";
import { upcomingBirDeadlines } from "@/lib/ph-payroll/bir-calendar";
import { validateBirPreparation } from "@/lib/ph-payroll/bir-validation";
import { computePayslip } from "@/lib/ph-payroll/payslip";
import { DEFAULT_PACK, getRulePack } from "@/lib/ph-payroll/rule-pack";
import { buildRegisterReport, payslipResultFromBreakdown, registerToCsv } from "@/lib/ph-payroll/register";
import { db } from "@/lib/db";
import { payrollRun, payslip, payrollEmployee } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import type { PayslipInput } from "@/lib/ph-payroll/types";

/**
 * PH payroll and BIR preparation tools. Read-only computation against the
 * dated rule packs in rules/; they never write to the books, post a payroll
 * run, or file a BIR return. All money amounts are integer centavos.
 */
const dayTypeEnum = z.enum([
  "ordinary",
  "restDay",
  "special",
  "specialRestDay",
  "regular",
  "regularRestDay",
  "doubleRegular",
  "doubleRegularRestDay",
]);
const dayStatusEnum = z.enum(["worked", "absent", "paidLeave", "unpaidLeave", "off"]);

export function registerPhPayrollTools(server: McpServer, ctx: AuthContext) {
  server.tool(
    "ph_payroll_prepare_payslip",
    "Prepare one semi-monthly Philippine payslip from the dated rule pack. All money amounts are integer centavos (₱25,000.00 = 2500000). Returns earnings, employee/employer statutory shares, TRAIN withholding, deductions/carryovers, net pay and warnings. Read-only: does not post a payroll run. Rule pack PH-2026 is unconfirmed until agency rates are verified.",
    {
      packCode: z.string().optional().describe("Rule pack code, defaults to PH-2026."),
      basis: z.enum(["monthly", "daily"]).describe("Pay basis."),
      rateCents: z.number().int().nonnegative().describe("Monthly salary or daily rate in integer centavos."),
      daysPerWeek: z.union([z.literal(5), z.literal(6)]).describe("Scheduled work days per week."),
      cutoff: z
        .union([z.literal(1), z.literal(2), z.literal("full")])
        .describe("First (1) or second (2) semi-monthly cutoff, or 'full' for a monthly run."),
      frequency: z
        .enum(["SEMI_MONTHLY", "MONTHLY"])
        .optional()
        .describe("TRAIN withholding table frequency; defaults to SEMI_MONTHLY."),
      days: z
        .array(
          z.object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("ISO calendar date."),
            dayType: dayTypeEnum.describe("Holiday/rest-day classification."),
            scheduled: z.boolean().describe("Whether the employee was scheduled to work."),
            status: dayStatusEnum.describe("Attendance/leave status."),
            lateMinutes: z.number().int().nonnegative().describe("Late minutes."),
            undertimeMinutes: z.number().int().nonnegative().describe("Undertime minutes."),
            workedMinutes: z.number().int().nonnegative().describe("Minutes worked within the shift."),
            nightMinutes: z.number().int().nonnegative().describe("Minutes worked between 10 PM and 6 AM."),
          })
        )
        .describe("One record per calendar day of the cutoff."),
      overtime: z
        .array(
          z.object({
            dayType: dayTypeEnum.describe("Day type of the approved overtime."),
            minutes: z.number().int().nonnegative().describe("Approved overtime minutes."),
            nightMinutes: z.number().int().nonnegative().describe("Overtime minutes between 10 PM and 6 AM."),
          })
        )
        .default([])
        .describe("Approved overtime blocks."),
      allowances: z
        .array(
          z.object({
            label: z.string().describe("Allowance label."),
            amountCents: z.number().int().describe("Amount in integer centavos."),
            taxable: z.boolean().describe("Whether the allowance is taxable."),
          })
        )
        .default([])
        .describe("Allowances for the cutoff."),
      deductions: z
        .array(
          z.object({
            kind: z.enum(["loan", "other"]).describe("Deduction kind."),
            label: z.string().describe("Deduction label."),
            amountCents: z.number().int().nonnegative().describe("Scheduled amount in integer centavos."),
          })
        )
        .default([])
        .describe("Loans and other deductions, in the order they are taken."),
      minimumWageEarner: z.boolean().default(false).describe("Exempt from withholding tax."),
      minimumNetCents: z.number().int().nonnegative().default(0).describe("Floor net pay in centavos."),
      thirteenthMonthAndDeMinimisCents: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe("Non-taxable 13th month / de minimis benefit in centavos (cap unconfirmed)."),
      statusBeforePeriod: dayStatusEnum.optional().describe("Status on the last scheduled work day before the period."),
    },
    (args) =>
      wrapTool(ctx, async () => {
        const pack = args.packCode ? getRulePack(args.packCode) : DEFAULT_PACK;
        const input: PayslipInput = {
          basis: args.basis,
          rateCents: args.rateCents,
          daysPerWeek: args.daysPerWeek,
          cutoff: args.cutoff,
          frequency: args.frequency,
          days: args.days,
          overtime: args.overtime,
          allowances: args.allowances,
          deductions: args.deductions,
          minimumWageEarner: args.minimumWageEarner,
          minimumNetCents: args.minimumNetCents,
          thirteenthMonthAndDeMinimisCents: args.thirteenthMonthAndDeMinimisCents,
          statusBeforePeriod: args.statusBeforePeriod ?? null,
        };
        return { pack: pack.code, packStatus: pack.status, payslip: computePayslip(input, pack) };
      })
  );

  server.tool(
    "ph_bir_upcoming_deadlines",
    "List upcoming Philippine BIR filing deadlines for one form code (e.g. 1601-C, 2550Q, 2551Q, 1701Q, 1701, 2316, 1604-C, 2307). Returns statutory date, weekend/holiday-adjusted due date, status and source reference. Includes an unconfirmed flag where the rule is not backed by buwiz-forms. Read-only; does not file anything.",
    {
      formCode: z.string().describe("BIR form code, with or without dashes."),
      count: z.number().int().min(1).max(24).default(4).describe("Maximum number of occurrences."),
      todayIso: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe("Reference date YYYY-MM-DD; defaults to today in Asia/Manila."),
    },
    ({ formCode, count, todayIso }) =>
      wrapTool(ctx, async () => ({
        formCode,
        deadlines: upcomingBirDeadlines(formCode, { count, ...(todayIso ? { todayIso } : {}) }),
      }))
  );

  server.tool(
    "ph_bir_validate_preparation",
    "Validate BIR form preparation fields against the ported eBIRForms rules (TIN check digit, official RDO code, period limits, required fields, 1601-C Schedule I dates). Read-only; returns ordered validation errors with exact official messages. Supports 1601-C, 2550Q, 2551Q, 1701Q, 1701, 1604-C and 2307.",
    {
      formCode: z.string().describe("BIR form code, with or without dashes."),
      tin: z.string().optional().describe("14-digit TIN (3-3-3-5) including branch code."),
      rdoCode: z.string().optional().describe("Official 3-digit RDO code."),
      taxpayerName: z.string().optional().describe("Registered taxpayer name."),
      address: z.string().optional().describe("Registered address."),
      zip: z.string().optional().describe("4-digit ZIP code."),
      phone: z.string().optional().describe("Philippine contact number."),
      email: z.string().optional().describe("Email address."),
      returnYear: z.number().int().optional().describe("Return year."),
      returnMonth: z.number().int().optional().describe("Return month 1-12."),
      returnQuarter: z.number().int().optional().describe("Return quarter 1-4."),
      returnPeriodEnd: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe("Period end date YYYY-MM-DD; must not be in the future."),
      withholdingAgentName: z.string().optional().describe("1601-C Item 8 withholding agent name."),
    },
    (args) =>
      wrapTool(ctx, async () => validateBirPreparation(args.formCode, args))
  );

  server.tool(
    "ph_payroll_register_for_run",
    "Read a completed payroll run's persisted payslips and return the Philippine payroll register: per-employee gross, SSS, PhilHealth, Pag-IBIG, BIR withholding, other deductions, net pay, the summed Total row, all warnings, and CSV. Read-only; all amounts in integer centavos.",
    {
      runId: z.string().uuid().describe("UUID of the payroll run."),
    },
    ({ runId }) =>
      wrapTool(ctx, async () => {
        const run = await db.query.payrollRun.findFirst({
          where: and(eq(payrollRun.id, runId), eq(payrollRun.organizationId, ctx.organizationId)),
        });
        if (!run) throw new Error("Payroll run not found for this organization");
        const slips = await db
          .select({
            employeeId: payslip.employeeId,
            grossAmount: payslip.grossAmount,
            netAmount: payslip.netAmount,
            taxAmount: payslip.taxAmount,
            deductionsBreakdown: payslip.deductionsBreakdown,
            employeeNumber: payrollEmployee.employeeNumber,
            employeeName: payrollEmployee.name,
          })
          .from(payslip)
          .innerJoin(payrollEmployee, eq(payslip.employeeId, payrollEmployee.id))
          .where(eq(payslip.payrollRunId, runId));
        const report = buildRegisterReport(
          run.payPeriodStart,
          run.payPeriodEnd,
          slips.map((s) => ({
            employeeNo: s.employeeNumber,
            employeeName: s.employeeName,
            result: payslipResultFromBreakdown({
              grossCents: s.grossAmount,
              taxCents: s.taxAmount,
              netCents: s.netAmount,
              breakdown: Array.isArray(s.deductionsBreakdown)
                ? (s.deductionsBreakdown as Array<{ name: string; amount: number; category: string }>)
                : [],
              packCode: run.rulePackCode ?? undefined,
            }),
          }))
        );
        return {
          rulePackCode: run.rulePackCode,
          register: report,
          csv: registerToCsv(report),
        };
      })
  );
}
