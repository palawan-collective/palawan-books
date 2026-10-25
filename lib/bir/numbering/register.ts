/**
 * The BIR document register: issuing and voiding numbers.
 *
 * `bir_document_register` is append-only (triggers in 0006_bir_numbering.sql).
 * A document's lifecycle is therefore expressed as a sequence of rows, never as
 * an edit:
 *
 *   ISSUED  INV-2026-000001   <- the number is reserved in the series
 *   VOID    INV-2026-000001   <- cancelled, with a reason; the number is never
 *                                reused and never handed back
 *
 * Every function here must be called inside the caller's transaction, so that
 * the register row commits atomically with the status change that caused it. If
 * the transaction rolls back, the number is not burnt (the counter increment is
 * a row UPDATE, not a PostgreSQL sequence) and no register row survives.
 */
import { sql } from "drizzle-orm";
import type { BirTx } from "@/lib/bir/audit/with-actor";
import { getNextBirNumber, rowsOf, yearFromDocumentDate } from "./sequence";

export interface IssueBirNumberInput {
  organizationId: string;
  invoiceId: string;
  /** Document date; its year labels the number. Defaults to today. */
  issueDate?: string | Date | null;
}

export interface IssuedBirNumber {
  number: string;
  /** True when the invoice already had a number — the call was a no-op. */
  alreadyIssued: boolean;
}

/** The number issued to an invoice, or null if it has never been finalized. */
export async function findIssuedBirNumber(
  tx: BirTx,
  invoiceId: string
): Promise<string | null> {
  const rows = rowsOf(
    await tx.execute(sql`
      SELECT "bir_invoice_number" FROM "bir_document_register"
       WHERE "invoice_id" = ${invoiceId} AND "action" = 'ISSUED'
       LIMIT 1
    `)
  );
  return rows.length === 0 ? null : String(rows[0].bir_invoice_number);
}

/**
 * Reserve a BIR number for an invoice and record it as ISSUED.
 *
 * Idempotent for already-issued invoices: the existing number is returned rather
 * than a second one being allocated, so a retried finalize cannot double-number
 * a document.
 *
 * A genuine concurrent race (two finalizations of the same invoice at once) is
 * NOT papered over. The unique index on (invoice_id, action) rejects the second
 * insert, which fails the transaction and rolls the counter back with it — no
 * number is lost, and the caller sees an error instead of a silent misnumber.
 */
export async function issueBirNumber(
  tx: BirTx,
  input: IssueBirNumberInput
): Promise<IssuedBirNumber> {
  const existing = await findIssuedBirNumber(tx, input.invoiceId);
  if (existing) {
    return { number: existing, alreadyIssued: true };
  }

  const year = yearFromDocumentDate(input.issueDate);
  const number = await getNextBirNumber(tx, input.organizationId, year);

  await tx.execute(sql`
    INSERT INTO "bir_document_register"
      ("organization_id", "invoice_id", "bir_invoice_number", "action")
    VALUES (${input.organizationId}, ${input.invoiceId}, ${number}, 'ISSUED')
  `);

  return { number, alreadyIssued: false };
}

/**
 * Cancel an issued invoice's number, recording why.
 *
 * Returns the retained number, or null when the invoice never had one (a draft
 * that never posted to the GL — nothing to cancel, and no register row is
 * written). The number itself is untouched: the series keeps its slot, which is
 * what "voided invoices retain their number" means.
 */
export async function voidBirNumber(
  tx: BirTx,
  input: { organizationId: string; invoiceId: string; reason: string }
): Promise<string | null> {
  const issued = await findIssuedBirNumber(tx, input.invoiceId);
  if (!issued) return null;

  const reason = input.reason?.trim();
  if (!reason) {
    // Mirrors the CHECK constraint on the table. Failing here gives a clear
    // message instead of a constraint violation from the driver.
    throw new Error(
      "A reason is required to void a BIR-numbered invoice (BIR cancellation must be explained)."
    );
  }

  await tx.execute(sql`
    INSERT INTO "bir_document_register"
      ("organization_id", "invoice_id", "bir_invoice_number", "action", "reason")
    VALUES (${input.organizationId}, ${input.invoiceId}, ${issued}, 'VOID', ${reason})
  `);

  return issued;
}
