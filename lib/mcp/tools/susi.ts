import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { wrapTool } from "@/lib/mcp/errors";
import type { AuthContext } from "@/lib/api/auth-context";
import {
  getLastNightClose,
  getMorningBrief,
  getPeriodCompare,
  getSupplierInvoices,
} from "@/lib/susi/outcomes";
import {
  countdownLabel,
  formatDeadlineDateLong,
  manilaTodayIso,
  TAX_PORTAL_URL,
  upcomingDeadlines,
} from "@/lib/tax/deadlines";

/**
 * SUSI outcome tools — the same outcome cards the blank-canvas home renders,
 * so an AI agent can pull an owner-ready brief instead of raw report tables.
 * Amounts are in integer cents; the card strings are already formatted.
 */
export function registerSusiTools(server: McpServer, ctx: AuthContext) {
  server.tool(
    "susi_morning_brief",
    "Get SUSI's morning brief for the current organization: cash and bank balances through yesterday, yesterday's net sales and labor, open receivables, payables due in 7 days, and the next BIR filing. Returns a formatted outcome card.",
    {},
    () =>
      wrapTool(ctx, async () => getMorningBrief(ctx.organizationId, ctx.userId))
  );

  server.tool(
    "susi_last_night_close",
    "Get SUSI's close for a trading day: net sales (VAT-excluded ledger revenue), gross POS tenders, revenue mix, labor as a daily payroll share, invoices issued that day, and open receivables. Defaults to yesterday in Asia/Manila.",
    {
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe("ISO date YYYY-MM-DD to close. Omit for yesterday."),
    },
    ({ date }) =>
      wrapTool(ctx, async () => getLastNightClose(ctx.organizationId, date ? { date } : {}))
  );

  server.tool(
    "susi_period_compare",
    "Compare this month to date with the same days in the prior month: revenue, gross profit, operating expenses, net income and labor, with percentage changes and revenue movers. Returns a formatted outcome card.",
    {},
    () => wrapTool(ctx, async () => getPeriodCompare(ctx.organizationId))
  );

  server.tool(
    "susi_supplier_invoices",
    "List suppliers with open bills, or pull one supplier's invoices (bills): open balance, overdue amount, aging buckets and recent invoices. Omit both inputs to list suppliers; pass supplierId or supplierName to pull one.",
    {
      supplierId: z.string().uuid().optional().describe("Contact UUID of the supplier."),
      supplierName: z
        .string()
        .optional()
        .describe('Supplier name fragment, e.g. "San Vicente Beverage".'),
    },
    ({ supplierId, supplierName }) =>
      wrapTool(ctx, async () =>
        getSupplierInvoices(ctx.organizationId, {
          ...(supplierId ? { supplierId } : {}),
          ...(supplierName ? { supplierName } : {}),
        })
      )
  );

  server.tool(
    "susi_tax_deadlines",
    "List upcoming Philippine BIR tax deadlines (monthly, quarterly and annual) for calendar-year taxpayers, sorted soonest first. Dates are in Asia/Manila; statutory dates that fall on a Saturday or Sunday are rolled forward to Monday and marked adjusted=true. Declared holidays are not applied — always cross-check the BIR Tax Reminder portal before filing.",
    {
      cadence: z
        .enum(["monthly", "quarterly", "annual"])
        .optional()
        .describe("Only return deadlines with this cadence. Omit for all."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .default(10)
        .describe("Maximum number of deadlines to return (1-50, default 10)."),
    },
    ({ cadence, limit }) =>
      wrapTool(ctx, async () => {
        const today = manilaTodayIso();
        const all = upcomingDeadlines(today);
        const filtered = cadence ? all.filter((d) => d.cadence === cadence) : all;
        return {
          today,
          portalUrl: TAX_PORTAL_URL,
          note: "Weekend rollover is applied; declared holidays are not. Confirm with the BIR Tax Reminder portal.",
          deadlines: filtered.slice(0, limit).map((d) => ({
            id: d.id,
            cadence: d.cadence,
            form: d.form,
            title: d.title,
            description: d.description,
            who: d.who,
            quarter: d.quarter ?? null,
            note: d.note ?? null,
            statutoryDate: d.statutoryDate,
            dueDate: d.dueDate,
            dueDateLabel: formatDeadlineDateLong(d.dueDate),
            adjusted: d.adjusted,
            daysUntil: d.daysUntil,
            countdown: countdownLabel(d.daysUntil),
          })),
        };
      })
  );
}
