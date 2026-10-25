/**
 * BIR invoice number allocation.
 *
 * Format: INV-{YYYY}-{000001} — the year of the document, then a six-digit
 * counter that is monotonic for the life of the organization.
 *
 * Guarantees, and how each one is obtained:
 *   - No duplicates: the counter row is locked with SELECT ... FOR UPDATE inside
 *     the caller's transaction, so two concurrent finalizations serialize.
 *   - No gaps on failure: the increment is a normal row UPDATE, so it rolls back
 *     with the transaction. (A PostgreSQL SEQUENCE would not — it would burn the
 *     number. That is why this is a table.)
 *   - No reuse: the counter only ever increases. A voided document keeps its
 *     number, it is never handed back to the pool.
 *
 * Must be called inside a transaction — `SELECT ... FOR UPDATE` is meaningless
 * outside one.
 */
import { sql } from "drizzle-orm";
import type { BirTx } from "@/lib/bir/audit/with-actor";

/** Prefix of the BIR-registered invoice series. */
export const BIR_INVOICE_PREFIX = "INV";

/** Width of the counter, zero-padded: 6 gives room for 999,999 documents/year. */
const COUNTER_WIDTH = 6;

export function formatBirInvoiceNumber(year: number, value: number): string {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new Error(`BIR invoice number: invalid year ${year}`);
  }
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`BIR invoice number: invalid counter ${value}`);
  }
  return `${BIR_INVOICE_PREFIX}-${year}-${String(value).padStart(COUNTER_WIDTH, "0")}`;
}

/** Extract the label year from a document date ("YYYY-MM-DD"). Falls back to today. */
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

/**
 * Allocate the next BIR invoice number for an organization.
 *
 * The first call for an organization creates its counter row. The
 * INSERT ... ON CONFLICT DO NOTHING is safe under concurrency: a second
 * transaction inserting the same primary key waits for the first to commit and
 * then does nothing, so the following SELECT ... FOR UPDATE always finds a row.
 */
export async function getNextBirNumber(
  tx: BirTx,
  organizationId: string,
  year: number
): Promise<string> {
  await tx.execute(sql`
    INSERT INTO "bir_invoice_sequence" ("organization_id", "current_value")
    VALUES (${organizationId}, 0)
    ON CONFLICT ("organization_id") DO NOTHING
  `);

  const locked = rowsOf(
    await tx.execute(sql`
      SELECT "current_value" FROM "bir_invoice_sequence"
      WHERE "organization_id" = ${organizationId}
      FOR UPDATE
    `)
  );

  if (locked.length === 0) {
    // Unreachable in practice: the upsert above guarantees the row exists and
    // the lock is held. Fail loudly rather than silently restarting at 1.
    throw new Error(
      `BIR invoice sequence row missing for organization ${organizationId}`
    );
  }

  const next = Number(locked[0].current_value ?? 0) + 1;

  await tx.execute(sql`
    UPDATE "bir_invoice_sequence"
       SET "current_value" = ${next}, "updated_at" = now()
     WHERE "organization_id" = ${organizationId}
  `);

  return formatBirInvoiceNumber(year, next);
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
