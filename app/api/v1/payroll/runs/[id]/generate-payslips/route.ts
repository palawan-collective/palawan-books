import { db } from "@/lib/db";
import {
  payrollRun,
  payrollItem,
  payslip,
  payrollItemTaxBreakdown,
  payrollItemDeduction,
  deductionType,
} from "@/lib/db/schema";
import { eq, and, sql, lte, inArray } from "drizzle-orm";
import { getAuthContext } from "@/lib/api/auth-context";
import { requireRole } from "@/lib/api/require-role";
import { handleError, ok, notFound, validationError } from "@/lib/api/response";
import { notDeleted } from "@/lib/db/soft-delete";
import { logAudit } from "@/lib/api/audit";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(request);
    requireRole(ctx, "manage:payroll");

    const run = await db.query.payrollRun.findFirst({
      where: and(
        eq(payrollRun.id, id),
        eq(payrollRun.organizationId, ctx.organizationId),
        notDeleted(payrollRun.deletedAt)
      ),
      with: { items: { with: { employee: true } } },
    });

    if (!run) return notFound("Payroll run");
    if (run.status !== "completed") return validationError("Can only generate payslips for completed runs");

    // Load per-item statutory/deduction breakdowns so payslips carry the same
    // PH (or US) lines that drove the journal posting.
    const itemIds = run.items.map((i) => i.id);
    const [taxLines, deductionLines] = await Promise.all([
      itemIds.length
        ? db
            .select({
              payrollItemId: payrollItemTaxBreakdown.payrollItemId,
              taxKind: payrollItemTaxBreakdown.taxKind,
              amount: payrollItemTaxBreakdown.amount,
            })
            .from(payrollItemTaxBreakdown)
            .where(inArray(payrollItemTaxBreakdown.payrollItemId, itemIds))
        : Promise.resolve([]),
      itemIds.length
        ? db
            .select({
              payrollItemId: payrollItemDeduction.payrollItemId,
              name: deductionType.name,
              amount: payrollItemDeduction.amount,
              category: deductionType.category,
            })
            .from(payrollItemDeduction)
            .innerJoin(deductionType, eq(payrollItemDeduction.deductionTypeId, deductionType.id))
            .where(inArray(payrollItemDeduction.payrollItemId, itemIds))
        : Promise.resolve([]),
    ]);

    const PH_TAX_LABELS: Record<string, string> = {
      ph_sss: "SSS",
      ph_philhealth: "PhilHealth",
      ph_pagibig: "Pag-IBIG",
      ph_compensation_tax: "Withholding tax",
    };

    // Calculate YTD values per employee
    const payslips: (typeof payslip.$inferInsert)[] = [];

    for (const item of run.items) {
      const breakdown = [
        ...taxLines
          .filter((t) => t.payrollItemId === item.id)
          .map((t) => ({
            code: t.taxKind === "ph_compensation_tax" ? "TAX" : PH_TAX_LABELS[t.taxKind] ?? t.taxKind,
            name: PH_TAX_LABELS[t.taxKind] ?? t.taxKind,
            amount: t.amount,
            category: t.taxKind === "ph_compensation_tax" ? "tax" : "pre_tax",
          })),
        ...deductionLines
          .filter((d) => d.payrollItemId === item.id)
          .map((d) => ({ code: "DEDUCTION", name: d.name, amount: d.amount, category: d.category })),
      ];
      // Get YTD totals for this employee across all completed runs up to this one
      const [ytd] = await db
        .select({
          ytdGross: sql<number>`coalesce(sum(${payrollItem.grossAmount}), 0)`.mapWith(Number),
          ytdNet: sql<number>`coalesce(sum(${payrollItem.netAmount}), 0)`.mapWith(Number),
          ytdTax: sql<number>`coalesce(sum(${payrollItem.taxAmount}), 0)`.mapWith(Number),
        })
        .from(payrollItem)
        .innerJoin(payrollRun, eq(payrollItem.payrollRunId, payrollRun.id))
        .where(and(
          eq(payrollItem.employeeId, item.employeeId),
          eq(payrollRun.status, "completed"),
          eq(payrollRun.organizationId, ctx.organizationId),
          lte(payrollRun.payPeriodEnd, run.payPeriodEnd)
        ));

      payslips.push({
        payrollRunId: run.id,
        employeeId: item.employeeId,
        payrollItemId: item.id,
        grossAmount: item.grossAmount,
        netAmount: item.netAmount,
        taxAmount: item.taxAmount,
        deductionsBreakdown: breakdown,
        ytdGross: ytd?.ytdGross || 0,
        ytdNet: ytd?.ytdNet || 0,
        ytdTax: ytd?.ytdTax || 0,
      });
    }

    if (payslips.length > 0) {
      await db.insert(payslip).values(payslips);
    }

    logAudit({ ctx, action: "generate_payslips", entityType: "payrollRun", entityId: id, request });

    return ok({ count: payslips.length });
  } catch (err) {
    return handleError(err);
  }
}
