/**
 * BIR 2550Q — Quarterly Value-Added Tax Return.
 *
 * Two independent sources, on purpose:
 *
 * - The SALES SPLIT (VATable / zero-rated / exempt) comes from invoice lines
 *   joined to their tax rate kind. Only the line knows why a sale carried no
 *   VAT, and the return reports zero-rated and exempt sales on different boxes
 *   because they carry different input-tax consequences.
 * - The VAT AMOUNTS (output and input) come from the ledger control accounts
 *   2200 and 1500, i.e. from what was actually posted. A return built from
 *   document lines alone misses manual journals, corrections and credit notes.
 *
 * If those two disagree the report says so instead of quietly picking one: a
 * difference is either a real posting error or a sale whose tax was posted
 * without a rate, and either way it must be looked at before filing.
 *
 * BOX NUMBERS: they are not repeated here. `getTaxProfileByCountry("PH")` in
 * lib/api/tax-profiles.ts already mirrors the 2550Q lines, and two copies of a
 * form layout drift the moment BIR revises the form. This module fills in the
 * boxes it can compute and leaves the rest empty rather than guessing.
 *
 * NOT YET DERIVABLE (reported as empty boxes, with a warning):
 *   17-22  input tax split by goods / services / capital goods / importation —
 *          the ledger knows the total (1500) but not the category.
 *   27     input tax carried over from the previous quarter — not stored.
 *   28     therefore assumes no carry-over.
 */
import { and, eq, gte, isNull, lte, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { invoice, invoiceLine, taxRate } from "@/lib/db/schema";
import { minorUnitsToDecimal } from "@/lib/money";
import { controlAccountMovement } from "@/lib/reports/tax-return";
import { getTaxProfileByCountry } from "@/lib/api/tax-profiles";
import { toCsv } from "@/lib/bir/csv";

export interface QuarterPeriod {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  startDate: string;
  endDate: string;
}

/** Calendar-quarter bounds. `quarter` is 1-4. */
export function quarterPeriod(year: number, quarter: number): QuarterPeriod {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error(`Invalid year: ${year}`);
  }
  if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4) {
    throw new Error(`Invalid quarter: ${quarter} (expected 1-4)`);
  }
  const startMonth = (quarter - 1) * 3; // 0, 3, 6, 9
  const start = new Date(Date.UTC(year, startMonth, 1));
  const end = new Date(Date.UTC(year, startMonth + 3, 0)); // last day of the quarter
  return {
    year,
    quarter: quarter as 1 | 2 | 3 | 4,
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

/** Which 2550Q box a rate kind's net sales belong in. */
type SalesBucket = "vatable" | "zeroRated" | "exempt" | "unclassified";

function bucketForKind(kind: string | null): SalesBucket {
  switch (kind) {
    case "standard":
    case "blocked":
    case "partial_block":
    case "sales_tax_us":
    case "reverse_charge":
      return "vatable";
    case "zero_rated":
      return "zeroRated";
    case "exempt":
    case "no_vat":
      return "exempt";
    default:
      // No rate on the line. Could be an oversight or a deliberately untaxed
      // line; either way it is not a VATable sale and it is not exempt by
      // declaration, so it gets its own bucket rather than being guessed into
      // one of the filing boxes.
      return "unclassified";
  }
}

export interface Vat2550QBox {
  box: string;
  label: string;
  /** Decimal string, or null when the data does not exist to fill it. */
  amount: string | null;
}

export interface Vat2550QReport {
  period: QuarterPeriod;
  currency: string;
  sales: {
    vatable: string;
    zeroRated: string;
    exempt: string;
    unclassified: string;
    total: string;
  };
  outputVat: {
    /** From the 2200 ledger control account. */
    fromLedger: string;
    /** Sum of invoice line tax on VATable lines. */
    fromSalesLines: string;
    difference: string;
  };
  inputVat: {
    /** From the 1500 ledger control account. */
    fromLedger: string;
  };
  netVatPayable: string;
  boxes: Vat2550QBox[];
  warnings: string[];
}

export async function buildVat2550Q(
  organizationId: string,
  period: QuarterPeriod
): Promise<Vat2550QReport> {
  const { startDate, endDate } = period;

  // Net sales per rate kind for invoices issued in the quarter.
  const byKind = await db
    .select({
      kind: taxRate.kind,
      net: sql<number>`COALESCE(SUM(${invoiceLine.amount}), 0)`.mapWith(Number),
      tax: sql<number>`COALESCE(SUM(${invoiceLine.taxAmount}), 0)`.mapWith(Number),
    })
    .from(invoiceLine)
    .innerJoin(invoice, eq(invoiceLine.invoiceId, invoice.id))
    .leftJoin(taxRate, eq(invoiceLine.taxRateId, taxRate.id))
    .where(
      and(
        eq(invoice.organizationId, organizationId),
        gte(invoice.issueDate, startDate),
        lte(invoice.issueDate, endDate),
        ne(invoice.status, "draft"),
        ne(invoice.status, "void"),
        isNull(invoice.deletedAt)
      )
    )
    .groupBy(taxRate.kind);

  const netByBucket: Record<SalesBucket, number> = {
    vatable: 0,
    zeroRated: 0,
    exempt: 0,
    unclassified: 0,
  };
  let lineTaxOnVatable = 0;

  for (const row of byKind) {
    const bucket = bucketForKind(row.kind);
    netByBucket[bucket] += row.net;
    if (bucket === "vatable") lineTaxOnVatable += row.tax;
  }

  const outputMovement = await controlAccountMovement(
    organizationId,
    "2200",
    startDate,
    endDate,
    "accrual"
  );
  const inputMovement = await controlAccountMovement(
    organizationId,
    "1500",
    startDate,
    endDate,
    "accrual"
  );

  const outputFromLedger = outputMovement.credits - outputMovement.debits;
  const inputFromLedger = inputMovement.debits - inputMovement.credits;

  const vatable = netByBucket.vatable;
  const zeroRated = netByBucket.zeroRated;
  const exempt = netByBucket.exempt;
  const unclassified = netByBucket.unclassified;
  const totalSales = vatable + zeroRated + exempt + unclassified;

  const netVat = outputFromLedger - inputFromLedger;

  const org = await db.query.organization.findFirst({
    where: (o, { eq: eqOp }) => eqOp(o.id, organizationId),
    columns: { defaultCurrency: true },
  });
  const currency = org?.defaultCurrency ?? "PHP";
  const fmt = (cents: number) => minorUnitsToDecimal(cents, currency);

  const warnings: string[] = [];
  const difference = outputFromLedger - lineTaxOnVatable;
  if (difference !== 0) {
    warnings.push(
      `Output VAT in the ledger (${fmt(outputFromLedger)}) differs from the tax on taxable sales lines (${fmt(lineTaxOnVatable)}) by ${fmt(difference)}. Check manual journals, credit notes and sales without a tax rate before filing.`
    );
  }
  if (unclassified !== 0) {
    warnings.push(
      `${fmt(unclassified)} of sales have no tax rate attached. They are counted in total sales but not in any vatable / zero-rated / exempt box.`
    );
  }
  if (zeroRated !== 0) {
    warnings.push(
      "Zero-rated sales are reported from the line's tax rate kind. Keep the supporting export/bond documents: BIR asks for them."
    );
  }
  if (netVat < 0) {
    warnings.push(
      "Input VAT exceeds output VAT this quarter. The negative amount is a carry-over credit, not a refund claim — 2550Q carries it forward."
    );
  }

  // Which computed figure lands in which box of the PH profile's 2550Q layout.
  // `null` means "the ledger does not know this" — shown empty, never as zero.
  const boxValues: Record<string, number | null> = {
    "12A": vatable,
    "12B": outputFromLedger,
    "13A": zeroRated,
    "14A": exempt,
    "15": totalSales,
    "16": outputFromLedger,
    "17": null,
    "18": null,
    "19": null,
    "20": null,
    "21": null,
    "22": null,
    "25": inputFromLedger,
    "26": netVat,
    "27": null,
    "28": netVat,
  };

  const profile = getTaxProfileByCountry("PH");
  const boxes: Vat2550QBox[] = (profile?.returnBoxes ?? []).map((b) => {
    const cents = boxValues[b.box];
    return {
      box: b.box,
      label: b.label,
      amount: cents === undefined || cents === null ? null : fmt(cents),
    };
  });

  if (boxes.some((b) => b.amount === null)) {
    warnings.push(
      "Boxes shown empty cannot be derived from the current ledger: the input tax split by goods/services/capital goods/importation is not recorded, and no prior-quarter carry-over is stored. Box 28 therefore assumes a carry-over of zero."
    );
  }

  return {
    period,
    currency,
    sales: {
      vatable: fmt(vatable),
      zeroRated: fmt(zeroRated),
      exempt: fmt(exempt),
      unclassified: fmt(unclassified),
      total: fmt(totalSales),
    },
    outputVat: {
      fromLedger: fmt(outputFromLedger),
      fromSalesLines: fmt(lineTaxOnVatable),
      difference: fmt(difference),
    },
    inputVat: { fromLedger: fmt(inputFromLedger) },
    netVatPayable: fmt(netVat),
    boxes,
    warnings,
  };
}

export function vat2550QCsv(report: Vat2550QReport): string {
  return toCsv(
    ["Box", "Description", `Amount (${report.currency})`],
    [
      ["Period", `Q${report.period.quarter} ${report.period.year}`, ""],
      ["From", report.period.startDate, ""],
      ["To", report.period.endDate, ""],
      ...report.boxes.map((b) => [b.box, b.label, b.amount]),
      ["", "", ""],
      ["Unclassified sales (no tax rate)", "", report.sales.unclassified],
      ["Output VAT per ledger", "", report.outputVat.fromLedger],
      ["Output VAT per sales lines", "", report.outputVat.fromSalesLines],
      ["Output VAT difference", "", report.outputVat.difference],
    ]
  );
}
