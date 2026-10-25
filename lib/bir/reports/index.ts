/**
 * One entry point for the four BIR reports, so the API route (and anything else
 * that wants a report) has one shape to handle.
 *
 * Everything here is pure data building — no HTTP, no auth. The route decides
 * who may read it; these functions decide what is true.
 */
import { buildSalesBook, salesBookCsv } from "./sales-book";
import { buildPurchaseBook, purchaseBookCsv } from "./purchase-book";
import { buildVat2550Q, quarterPeriod, vat2550QCsv } from "./vat-2550q";
import { buildTrialBalance, trialBalanceCsv } from "./trial-balance";

export const BIR_REPORT_TYPES = [
  "sales-book",
  "purchase-book",
  "2550q",
  "trial-balance",
] as const;

export type BirReportType = (typeof BIR_REPORT_TYPES)[number];

export function isBirReportType(value: string): value is BirReportType {
  return (BIR_REPORT_TYPES as readonly string[]).includes(value);
}

/** The report needs different parameters; the caller must answer with a 400. */
export class BirReportParamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BirReportParamError";
  }
}

export interface BirReportParams {
  startDate?: string | null;
  endDate?: string | null;
  year?: number | null;
  quarter?: number | null;
}

export interface BirReportResult {
  type: BirReportType;
  title: string;
  period: { startDate: string; endDate: string };
  /** Structured payload — what the UI renders. */
  json: unknown;
  /** The same data as a CSV file. */
  csv: string;
  /** Suggested download name, dated so two downloads never overwrite. */
  filename: string;
}

/** Inclusive YYYY-MM-DD, with a real calendar date behind it. */
export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function requireRange(params: BirReportParams): { startDate: string; endDate: string } {
  const { startDate, endDate } = params;
  if (!startDate || !endDate) {
    throw new BirReportParamError(
      "startDate and endDate are required (YYYY-MM-DD)."
    );
  }
  if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
    throw new BirReportParamError(
      `Invalid date: expected YYYY-MM-DD, got startDate=${startDate} endDate=${endDate}.`
    );
  }
  if (startDate > endDate) {
    throw new BirReportParamError(
      `startDate (${startDate}) is after endDate (${endDate}).`
    );
  }
  return { startDate, endDate };
}

function filenameFor(type: BirReportType, period: { startDate: string; endDate: string }) {
  return `bir-${type}-${period.startDate}-${period.endDate}.csv`;
}

export async function buildBirReport(
  type: BirReportType,
  organizationId: string,
  params: BirReportParams
): Promise<BirReportResult> {
  switch (type) {
    case "sales-book": {
      const { startDate, endDate } = requireRange(params);
      const report = await buildSalesBook(organizationId, startDate, endDate);
      return {
        type,
        title: "BIR Sales Book",
        period: { startDate, endDate },
        json: report,
        csv: salesBookCsv(report),
        filename: filenameFor(type, { startDate, endDate }),
      };
    }

    case "purchase-book": {
      const { startDate, endDate } = requireRange(params);
      const report = await buildPurchaseBook(organizationId, startDate, endDate);
      return {
        type,
        title: "BIR Purchase Book",
        period: { startDate, endDate },
        json: report,
        csv: purchaseBookCsv(report),
        filename: filenameFor(type, { startDate, endDate }),
      };
    }

    case "2550q": {
      // Quarterly by definition: the form is filed per calendar quarter. A
      // free date range would produce a report that cannot be filed, so it is
      // not offered.
      const { year, quarter } = params;
      if (!year || !quarter) {
        throw new BirReportParamError(
          "year and quarter are required for 2550Q (e.g. year=2026&quarter=1)."
        );
      }
      let period;
      try {
        period = quarterPeriod(year, quarter);
      } catch (error) {
        throw new BirReportParamError((error as Error).message);
      }
      const report = await buildVat2550Q(organizationId, period);
      return {
        type,
        title: `BIR 2550Q — Q${period.quarter} ${period.year}`,
        period: { startDate: period.startDate, endDate: period.endDate },
        json: report,
        csv: vat2550QCsv(report),
        filename: filenameFor(type, period).replace(
          // The quarter is clearer in the file name than a date range.
          `-${period.startDate}-${period.endDate}`,
          `-${period.year}-Q${period.quarter}`
        ),
      };
    }

    case "trial-balance": {
      const { startDate, endDate } = requireRange(params);
      const report = await buildTrialBalance(organizationId, startDate, endDate);
      return {
        type,
        title: "BIR Trial Balance",
        period: { startDate, endDate },
        json: report,
        csv: trialBalanceCsv(report),
        filename: filenameFor(type, { startDate, endDate }),
      };
    }
  }
}
