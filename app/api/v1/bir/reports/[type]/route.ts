import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/api/auth-context";
import { requireRole } from "@/lib/api/require-role";
import { handleError, validationError } from "@/lib/api/response";
import { assertBirCompliant } from "@/lib/bir/compliance-guard";
import {
  BIR_REPORT_TYPES,
  BirReportParamError,
  buildBirReport,
  isBirReportType,
} from "@/lib/bir/reports";

/**
 * One export route for all four BIR reports.
 *
 *   GET /api/v1/bir/reports/sales-book?startDate=2026-01-01&endDate=2026-03-31
 *   GET /api/v1/bir/reports/purchase-book?...&format=csv
 *   GET /api/v1/bir/reports/2550q?year=2026&quarter=1
 *   GET /api/v1/bir/reports/trial-balance?startDate=...&endDate=...
 *
 * `format` is `json` (default) or `csv`. One route rather than four because the
 * four reports share parameters, permissions and file naming; four routes would
 * be four places for those to drift.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ type: string }> }
) {
  try {
    const ctx = await getAuthContext(request);
    requireRole(ctx, "view:data");

    // BIR lockdown: the books behind these returns are only valid for a
    // registered taxpayer, and an unverified org must not export something that
    // looks fileable.
    await assertBirCompliant(ctx.organizationId);

    const { type } = await params;
    if (!isBirReportType(type)) {
      return validationError(
        `Unknown report "${type}". Expected one of: ${BIR_REPORT_TYPES.join(", ")}.`
      );
    }

    const url = new URL(request.url);
    const format = (url.searchParams.get("format") || "json").toLowerCase();
    if (format !== "json" && format !== "csv") {
      return validationError(`Unsupported format "${format}". Use json or csv.`);
    }

    const yearParam = url.searchParams.get("year");
    const quarterParam = url.searchParams.get("quarter");
    const year = yearParam === null ? null : Number(yearParam);
    const quarter = quarterParam === null ? null : Number(quarterParam);

    if (year !== null && !Number.isFinite(year)) {
      return validationError(`Invalid year: ${yearParam}`);
    }
    if (quarter !== null && !Number.isFinite(quarter)) {
      return validationError(`Invalid quarter: ${quarterParam}`);
    }

    const report = await buildBirReport(type, ctx.organizationId, {
      startDate: url.searchParams.get("startDate"),
      endDate: url.searchParams.get("endDate"),
      year,
      quarter,
    });

    if (format === "csv") {
      return new NextResponse(report.csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${report.filename}"`,
          // A filed return must not be served from a cache after the books move.
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({
      type: report.type,
      title: report.title,
      period: report.period,
      data: report.json,
    });
  } catch (err) {
    // Bad parameters are the caller's fault and must not look like a server
    // error: the UI shows this message to an accountant who can fix it.
    if (err instanceof BirReportParamError) {
      return validationError(err.message);
    }
    return handleError(err);
  }
}
