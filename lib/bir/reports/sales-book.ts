/**
 * BIR Sales Book for a date range.
 *
 * The Sales Book is the list of sales invoices an examiner asks for first, and
 * it has to agree with the VAT return to the peso. Two deliberate choices:
 *
 * - Draft invoices are excluded. They are not yet documents.
 * - Voided invoices ARE listed, with the status shown, but contribute nothing to
 *   the totals. A cancelled invoice keeps its number and must never disappear
 *   from the book (that is the whole point of the numbering); it just must not
 *   be counted as a sale.
 */
import { and, asc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { birDocumentRegister, invoice } from "@/lib/db/schema";
import { minorUnitsToDecimal } from "@/lib/money";
import { formatTin } from "@/lib/bir/format";
import { toCsv } from "@/lib/bir/csv";

export interface SalesBookRow {
  date: string;
  invoiceNumber: string;
  birInvoiceNumber: string | null;
  customerTin: string | null;
  customerName: string;
  gross: string;
  vat: string;
  net: string;
  currency: string;
  status: string;
  isTaxInclusive: boolean;
}

export interface SalesBookReport {
  startDate: string;
  endDate: string;
  currency: string;
  rows: SalesBookRow[];
  totals: {
    gross: string;
    vat: string;
    net: string;
    invoices: number;
    voidInvoices: number;
  };
}

export async function buildSalesBook(
  organizationId: string,
  startDate: string,
  endDate: string
): Promise<SalesBookReport> {
  const invoices = await db.query.invoice.findMany({
    where: and(
      eq(invoice.organizationId, organizationId),
      gte(invoice.issueDate, startDate),
      lte(invoice.issueDate, endDate),
      ne(invoice.status, "draft"),
      isNull(invoice.deletedAt)
    ),
    with: { contact: true },
    orderBy: [asc(invoice.issueDate), asc(invoice.invoiceNumber)],
  });

  // One query for every BIR number rather than one per invoice.
  const birNumbers = new Map<string, string>();
  if (invoices.length > 0) {
    const issued = await db
      .select({
        invoiceId: birDocumentRegister.invoiceId,
        birInvoiceNumber: birDocumentRegister.birInvoiceNumber,
      })
      .from(birDocumentRegister)
      .where(
        and(
          eq(birDocumentRegister.organizationId, organizationId),
          eq(birDocumentRegister.action, "ISSUED"),
          inArray(
            birDocumentRegister.invoiceId,
            invoices.map((i) => i.id)
          )
        )
      );
    for (const row of issued) {
      if (row.invoiceId && row.birInvoiceNumber) {
        birNumbers.set(row.invoiceId, row.birInvoiceNumber);
      }
    }
  }

  let gross = 0;
  let vat = 0;
  let net = 0;
  let counted = 0;
  let voided = 0;

  const rows: SalesBookRow[] = invoices.map((inv) => {
    const isVoid = inv.status === "void";
    if (isVoid) {
      voided += 1;
    } else {
      gross += inv.total;
      vat += inv.taxTotal;
      net += inv.subtotal;
      counted += 1;
    }

    return {
      date: String(inv.issueDate),
      invoiceNumber: inv.invoiceNumber,
      birInvoiceNumber: birNumbers.get(inv.id) ?? null,
      // BIR prints TIN and branch together; fall back to the generic tax number
      // so a contact captured before 2.3 still appears with something.
      customerTin:
        formatTin(inv.contact?.tin, inv.contact?.branchCode) ??
        inv.contact?.taxNumber ??
        null,
      customerName: inv.contact?.name ?? "Unknown",
      gross: minorUnitsToDecimal(inv.total, inv.currencyCode),
      vat: minorUnitsToDecimal(inv.taxTotal, inv.currencyCode),
      net: minorUnitsToDecimal(inv.subtotal, inv.currencyCode),
      currency: inv.currencyCode,
      status: inv.status,
      isTaxInclusive: inv.isTaxInclusive,
    };
  });

  // A Sales Book spanning currencies cannot be totalled honestly in one number;
  // take the org's most common document currency and let the per-row currency
  // column carry the rest.
  const currency =
    rows.find((r) => r.status !== "void")?.currency ??
    (await orgCurrency(organizationId));

  return {
    startDate,
    endDate,
    currency,
    rows,
    totals: {
      gross: minorUnitsToDecimal(gross, currency),
      vat: minorUnitsToDecimal(vat, currency),
      net: minorUnitsToDecimal(net, currency),
      invoices: counted,
      voidInvoices: voided,
    },
  };
}

/**
 * The currency the totals are expressed in. Mixed-currency books are a real
 * limitation, not a design choice: BIR books are peso books.
 */
async function orgCurrency(organizationId: string): Promise<string> {
  const org = await db.query.organization.findFirst({
    where: (o, { eq }) => eq(o.id, organizationId),
    columns: { defaultCurrency: true },
  });
  return org?.defaultCurrency ?? "PHP";
}

export function salesBookCsv(report: SalesBookReport): string {
  return toCsv(
    [
      "Date",
      "Invoice No.",
      "BIR Invoice No.",
      "Customer TIN",
      "Customer Name",
      "Gross Amount",
      "VAT Amount",
      "Net Amount",
      "Currency",
      "Status",
      "VAT Inclusive",
    ],
    report.rows.map((r) => [
      r.date,
      r.invoiceNumber,
      r.birInvoiceNumber,
      r.customerTin,
      r.customerName,
      r.gross,
      r.vat,
      r.net,
      r.currency,
      r.status,
      r.isTaxInclusive ? "Yes" : "No",
    ])
  );
}
