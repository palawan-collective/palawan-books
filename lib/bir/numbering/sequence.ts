/**
 * BIR invoice number: the format specification and counter reads.
 *
 * Allocation itself lives in the DATABASE — `bir_issue_invoice_number()` in
 * drizzle/0007_bir_compliance.sql, fired by the triggers on `invoice`. It was
 * moved there because five different code paths post an invoice (single send,
 * bulk send, MCP bulk send, recurring generation, Stripe sync) and an
 * application-side allocator only numbers the paths that remember to call it.
 * A trigger cannot be forgotten, and it also covers direct SQL.
 *
 * There is deliberately NO TypeScript allocator. Two implementations of one
 * numbering rule, in two languages, is how a series drifts. What stays here is
 * the format itself — so tests can check the SQL output against a readable
 * definition — plus the read helpers used by tests and the archive job.
 *
 * Guarantees provided by the SQL function, restated here because this is the
 * module a reader will look at first:
 *   - No duplicates: the counter row is locked with SELECT ... FOR UPDATE inside
 *     the issuing transaction, so concurrent finalizations serialize.
 *   - No gaps on failure: the increment is an ordinary row UPDATE, so a rollback
 *     releases the number. A PostgreSQL SEQUENCE would keep it and burn a gap.
 *   - No reuse: the counter only increases; a voided number is never reissued.
 */
import { sql } from "drizzle-orm";
import type { BirTx } from "@/lib/bir/audit/with-actor";

/** Prefix of the BIR-registered invoice series. */
export const BIR_INVOICE_PREFIX = "INV";

/** Zero-padded counter width: 6 gives room for 999,999 documents per year. */
export const BIR_COUNTER_WIDTH = 6;

/**
 * The canonical format, mirroring the SQL:
 *   'INV-' || to_char(document_date, 'YYYY') || '-' || lpad(n, 6, '0')
 */
export function formatBirInvoiceNumber(year: number, value: number): string {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new Error(`BIR invoice number: invalid year ${year}`);
  }
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`BIR invoice number: invalid counter ${value}`);
  }
  return `${BIR_INVOICE_PREFIX}-${year}-${String(value).padStart(BIR_COUNTER_WIDTH, "0")}`;
}

/** The label year for a document date ("YYYY-MM-DD"). Falls back to today. */
export function yearFromDocumentDate(issueDate: string | Date | null | undefined): number {
  if (typeof issueDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(issueDate)) {
    return Number(issueDate.slice(0, 4));
  }
  if (issueDate instanceof Date && !Number.isNaN(issueDate.getTime())) {
    return issueDate.getUTCFullYear();
  }
  return new Date().getUTCFullYear();
}

/** drizzle's execute() returns a QueryResult for node-postgres; normalise it. */
export function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  const rows = (result as { rows?: unknown[] })?.rows;
  return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
}

/** Current counter value for an organization (0 when nothing has been issued). */
export async function getBirSequenceValue(
  tx: BirTx,
  organizationId: string
): Promise<number> {
  const rows = rowsOf(
    await tx.execute(sql`
      SELECT "current_value" FROM "bir_invoice_sequence"
      WHERE "organization_id" = ${organizationId}
    `)
  );
  return rows.length === 0 ? 0 : Number(rows[0].current_value ?? 0);
}
