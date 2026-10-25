/**
 * BIR Purchase Book for a date range.
 *
 * Same shape and the same rules as the Sales Book: drafts excluded, voided bills
 * listed but not counted. The column that matters most here is the SUPPLIER's
 * invoice number — BIR wants the number printed on the supplier's document, not
 * ours. `bill.billNumber` is our own series and can never stand in for it, so it
 * is only a fallback when the supplier number was never captured, and the report
 * says so with a warning rather than silently substituting it.
 */
import { and, asc, eq, gte, isNull, lte, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { bill } from "@/lib/db/schema";
import { minorUnitsToDecimal } from "@/lib/money";
import { formatTin } from "@/lib/bir/format";
import { toCsv } from "@/lib/bir/csv";

export interface PurchaseBookRow {
  date: string;
  supplierInvoiceNumber: string | null;
  billNumber: string;
  supplierTin: string | null;
  supplierName: string;
  gross: string;
  inputVat: string;
  net: string;
  currency: string;
  status: string;
}

export interface PurchaseBookReport {
  startDate: string;
  endDate: string;
  currency: string;
  rows: PurchaseBookRow[];
  totals: {
    gross: string;
    inputVat: string;
    net: string;
    bills: number;
    voidBills: number;
  };
  warnings: string[];
}

export async function buildPurchaseBook(
  organizationId: string,
  startDate: string,
  endDate: string
): Promise<PurchaseBookReport> {
  const bills = await db.query.bill.findMany({
    where: and(
      eq(bill.organizationId, organizationId),
      gte(bill.issueDate, startDate),
      lte(bill.issueDate, endDate),
      ne(bill.status, "draft"),
      isNull(bill.deletedAt)
    ),
    with: { contact: true },
    orderBy: [asc(bill.issueDate), asc(bill.billNumber)],
  });

  let gross = 0;
  let inputVat = 0;
  let net = 0;
  let counted = 0;
  let voided = 0;
  let missingSupplierNumber = 0;

  const rows: PurchaseBookRow[] = bills.map((b) => {
    const isVoid = b.status === "void";
    if (isVoid) {
      voided += 1;
    } else {
      gross += b.total;
      inputVat += b.taxTotal;
      net += b.subtotal;
      counted += 1;
    }
    if (!b.supplierInvoiceNumber && !isVoid) missingSupplierNumber += 1;

    return {
      date: String(b.issueDate),
      supplierInvoiceNumber: b.supplierInvoiceNumber ?? null,
      billNumber: b.billNumber,
      supplierTin:
        formatTin(b.contact?.tin, b.contact?.branchCode) ??
        b.contact?.taxNumber ??
        null,
      supplierName: b.contact?.name ?? "Unknown",
      gross: minorUnitsToDecimal(b.total, b.currencyCode),
      inputVat: minorUnitsToDecimal(b.taxTotal, b.currencyCode),
      net: minorUnitsToDecimal(b.subtotal, b.currencyCode),
      currency: b.currencyCode,
      status: b.status,
    };
  });

  const org = await db.query.organization.findFirst({
    where: (o, { eq }) => eq(o.id, organizationId),
    columns: { defaultCurrency: true },
  });
  const currency = rows.find((r) => r.status !== "void")?.currency ?? org?.defaultCurrency ?? "PHP";

  const warnings: string[] = [];
  if (missingSupplierNumber > 0) {
    warnings.push(
      `${missingSupplierNumber} bill(s) have no supplier invoice number. BIR wants the supplier's own number; the internal bill number is shown instead.`
    );
  }
  const missingTin = rows.filter((r) => r.status !== "void" && !r.supplierTin).length;
  if (missingTin > 0) {
    warnings.push(`${missingTin} bill(s) have no supplier TIN on file.`);
  }

  return {
    startDate,
    endDate,
    currency,
    rows,
    totals: {
      gross: minorUnitsToDecimal(gross, currency),
      inputVat: minorUnitsToDecimal(inputVat, currency),
      net: minorUnitsToDecimal(net, currency),
      bills: counted,
      voidBills: voided,
    },
    warnings,
  };
}

export function purchaseBookCsv(report: PurchaseBookReport): string {
  return toCsv(
    [
      "Date",
      "Supplier Invoice No.",
      "Bill No.",
      "Supplier TIN",
      "Supplier Name",
      "Gross Amount",
      "Input VAT",
      "Net Amount",
      "Currency",
      "Status",
    ],
    report.rows.map((r) => [
      r.date,
      // Blank rather than our own number in the supplier's column: putting our
      // series there would read as a supplier document number to an examiner.
      r.supplierInvoiceNumber,
      r.billNumber,
      r.supplierTin,
      r.supplierName,
      r.gross,
      r.inputVat,
      r.net,
      r.currency,
      r.status,
    ])
  );
}
