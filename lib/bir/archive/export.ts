/**
 * BIR archive: build the exportable snapshot of a closed tax year.
 *
 * Scope of an archive run: invoices issued before the current year, the document
 * register rows that number them, and the fiscal years that closed before the
 * current year. BIR expects books to be producible for ten years, and the
 * application keeps everything anyway — the archive is the off-site, immutable
 * copy that survives losing the database.
 *
 * What is deliberately NOT duplicated here: `bir_audit_log`. It is append-only
 * and never purged, so the database remains its system of record; the manifest
 * records its row count instead, which is enough to spot a discrepancy without
 * copying the whole trail every month.
 *
 * Amounts are stored as integer minor units (centavos for PHP). The JSON keeps
 * them as minor units, machine-readable and exact; the CSV renders them as
 * decimal strings, because a Sales Book is read by a person and filed on paper.
 */
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  birAuditLog,
  birDocumentRegister,
  fiscalYear,
  invoice,
  organization,
} from "@/lib/db/schema";
import { notDeleted } from "@/lib/db/soft-delete";
import { formatTin } from "@/lib/bir/format";
import { minorUnitsToDecimal } from "@/lib/money";

/** Statuses that mean the document was issued (or cancelled after issuing). */
export const BIR_ARCHIVE_INVOICE_STATUSES = ["sent", "partial", "paid", "void"] as const;

export const BIR_ARCHIVE_FORMAT = "bir-archive/1";

/** Years a BIR taxpayer must be able to produce. */
export const BIR_RETENTION_YEARS = 10;

/** The default archive cut-off: everything before the current year. */
export function defaultArchiveYear(now: Date = new Date()): number {
  return now.getUTCFullYear() - 1;
}

export interface BirArchiveInvoice {
  id: string;
  invoiceNumber: string;
  birInvoiceNumber: string | null;
  issueDate: string;
  dueDate: string;
  status: string;
  currencyCode: string;
  subtotal: number;
  taxTotal: number;
  total: number;
  amountPaid: number;
  amountDue: number;
  reference: string | null;
  customerName: string | null;
  customerTin: string | null;
  lines: {
    description: string;
    quantity: number;
    unitPrice: number;
    taxAmount: number;
    amount: number;
  }[];
}

export interface BirArchivePayload {
  format: string;
  organization: { id: string; name: string; birEnabled: boolean };
  generatedAt: string;
  untilYear: number;
  counts: {
    invoices: number;
    invoiceLines: number;
    registerRows: number;
    fiscalYears: number;
    auditLogRows: number;
  };
  invoices: BirArchiveInvoice[];
  register: {
    invoiceId: string;
    birInvoiceNumber: string;
    action: string;
    reason: string | null;
    actorId: string | null;
    createdAt: string;
  }[];
  fiscalYears: {
    name: string;
    startDate: string;
    endDate: string;
    isClosed: boolean;
  }[];
}

export interface BirArchive {
  payload: BirArchivePayload;
  json: string;
  csv: string;
  manifest: string;
  untilYear: number;
}

import { csvRow } from "@/lib/bir/csv";

/**
 * Sales Book columns — Date, Invoice No., BIR Invoice No., Customer TIN,
 * Customer Name, Gross, VAT, Net. Not the Phase 3 report UI: this is the file
 * that leaves the building.
 */
function buildSalesBookCsv(payload: BirArchivePayload): string {
  const header = csvRow([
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
  ]);

  const rows = payload.invoices.map((inv) =>
    csvRow([
      inv.issueDate,
      inv.invoiceNumber,
      // A cancelled document keeps its number and still appears in the book.
      inv.birInvoiceNumber ?? "",
      inv.customerTin,
      inv.customerName,
      minorUnitsToDecimal(inv.total, inv.currencyCode),
      minorUnitsToDecimal(inv.taxTotal, inv.currencyCode),
      minorUnitsToDecimal(inv.subtotal, inv.currencyCode),
      inv.currencyCode,
      inv.status,
    ])
  );

  return [header, ...rows].join("\r\n") + "\r\n";
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * The archive payload without the run timestamp.
 *
 * `generatedAt` changes on every invocation, so hashing the serialised payload
 * as-is would give the same books a different checksum each time and make the
 * manifest useless for comparison. Everything else in the payload is data, so
 * the digest is taken over this view instead. `JSON.stringify` drops the
 * `undefined` property, which keeps the remaining key order identical to the
 * exported file.
 */
function archiveDataJson(payload: BirArchivePayload): string {
  return JSON.stringify({ ...payload, generatedAt: undefined }, null, 2);
}

/**
 * Collect a BIR archive for one organization.
 *
 * `untilYear` defaults to last year: a year is archived once it has closed, and
 * the current year is still open (numbers are still being issued into it).
 */
export async function buildBirArchive(
  organizationId: string,
  options: { untilYear?: number; now?: Date } = {}
): Promise<BirArchive> {
  const untilYear = options.untilYear ?? defaultArchiveYear(options.now ?? new Date());
  const untilDate = `${untilYear}-12-31`;
  const generatedAt = new Date().toISOString();

  const org = await db.query.organization.findFirst({
    where: eq(organization.id, organizationId),
    columns: { id: true, name: true, birEnabled: true },
  });
  if (!org) {
    throw new Error(`BIR archive: organization ${organizationId} not found`);
  }

  const invoiceRows = await db.query.invoice.findMany({
    where: and(
      eq(invoice.organizationId, organizationId),
      notDeleted(invoice.deletedAt),
      lte(invoice.issueDate, untilDate),
      inArray(invoice.status, [...BIR_ARCHIVE_INVOICE_STATUSES])
    ),
    with: { lines: true, contact: true },
    orderBy: [asc(invoice.issueDate), asc(invoice.invoiceNumber)],
  });

  const invoiceIds = invoiceRows.map((row) => row.id);

  const registerRows =
    invoiceIds.length === 0
      ? []
      : await db.query.birDocumentRegister.findMany({
          where: and(
            eq(birDocumentRegister.organizationId, organizationId),
            inArray(birDocumentRegister.invoiceId, invoiceIds)
          ),
          orderBy: [asc(birDocumentRegister.createdAt)],
        });

  // BIR number per invoice, from the register (never from the invoice row — the
  // register is the system of record for the series).
  const birNumberByInvoice = new Map<string, string>();
  for (const row of registerRows) {
    if (row.action === "ISSUED") birNumberByInvoice.set(row.invoiceId, row.birInvoiceNumber);
  }

  const fiscalYears = await db.query.fiscalYear.findMany({
    where: and(
      eq(fiscalYear.organizationId, organizationId),
      isNotNull(fiscalYear.endDate),
      lte(fiscalYear.endDate, untilDate)
    ),
    orderBy: [asc(fiscalYear.startDate)],
  });

  const [auditCount] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(birAuditLog)
    .where(eq(birAuditLog.organizationId, organizationId));

  const invoices: BirArchiveInvoice[] = invoiceRows.map((row) => ({
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    birInvoiceNumber: birNumberByInvoice.get(row.id) ?? null,
    issueDate: String(row.issueDate),
    dueDate: String(row.dueDate),
    status: row.status,
    currencyCode: row.currencyCode,
    subtotal: row.subtotal,
    taxTotal: row.taxTotal,
    total: row.total,
    amountPaid: row.amountPaid,
    amountDue: row.amountDue,
    reference: row.reference,
    customerName: row.contact?.name ?? null,
    // BIR prints TIN and branch together, so a contact with a valid PH TIN is
    // formatted "123-456-789-00000". Falls back to the generic tax number for
    // contacts that only carry one (and for non-PH data), because an empty
    // Customer TIN column is a filing defect.
    customerTin:
      formatTin(row.contact?.tin, row.contact?.branchCode) ?? row.contact?.taxNumber ?? null,
    lines: (row.lines ?? []).map((line) => ({
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxAmount: line.taxAmount,
      amount: line.amount,
    })),
  }));

  const payload: BirArchivePayload = {
    format: BIR_ARCHIVE_FORMAT,
    organization: { id: org.id, name: org.name, birEnabled: org.birEnabled },
    generatedAt,
    untilYear,
    counts: {
      invoices: invoices.length,
      invoiceLines: invoices.reduce((sum, inv) => sum + inv.lines.length, 0),
      registerRows: registerRows.length,
      fiscalYears: fiscalYears.length,
      auditLogRows: auditCount?.count ?? 0,
    },
    invoices,
    register: registerRows.map((row) => ({
      invoiceId: row.invoiceId,
      birInvoiceNumber: row.birInvoiceNumber,
      action: row.action,
      reason: row.reason,
      actorId: row.actorId,
      createdAt: row.createdAt.toISOString(),
    })),
    fiscalYears: fiscalYears.map((year) => ({
      name: year.name,
      startDate: String(year.startDate),
      endDate: String(year.endDate),
      isClosed: year.isClosed,
    })),
  };

  const json = JSON.stringify(payload, null, 2);
  const csv = buildSalesBookCsv(payload);
  const manifest = JSON.stringify(
    {
      format: "bir-archive-manifest/1",
      organizationId,
      untilYear,
      generatedAt,
      counts: payload.counts,
      // Tamper evidence: a checksum of the payload of each artefact. The JSON
      // checksum deliberately excludes `generatedAt` — it must describe the
      // books, not the clock, so re-running the archive on unchanged data
      // yields the same hash. `generatedAt` is recorded above, so a verifier
      // can strip the field from the stored file and reproduce the hash.
      sha256: { json: sha256(archiveDataJson(payload)), csv: sha256(csv) },
      retentionYears: BIR_RETENTION_YEARS,
      note:
        "bir_audit_log is append-only and retained in the database; only its row count is recorded here.",
    },
    null,
    2
  );

  return { payload, json, csv, manifest, untilYear };
}
