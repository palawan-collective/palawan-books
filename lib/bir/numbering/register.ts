/**
 * The BIR document register: issuing and voiding numbers.
 *
 * `bir_document_register` is append-only (triggers in 0006_bir_numbering.sql).
 * A document's lifecycle is expressed as a sequence of rows, never as an edit:
 *
 *   ISSUED  INV-2026-000001   <- the number is reserved in the series
 *   VOID    INV-2026-000001   <- cancelled with a reason; never reused
 *
 * Issuing is normally NOT done from here. The invoice lifecycle is driven by the
 * `bir_issue_invoice_number_on_finalize` trigger (drizzle/0007_bir_compliance.sql),
 * so that every path which posts an invoice is numbered whether or not it knows
 * about BIR. `issueBirNumber()` below is the programmatic entry point to that
 * same SQL function — one implementation, two ways to reach it — for backfills
 * and tests. It allocates without changing an invoice's status.
 */
import { sql } from "drizzle-orm";
import type { BirTx } from "@/lib/bir/audit/with-actor";
import { rowsOf } from "./sequence";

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
 * Delegates to `bir_issue_invoice_number()`, the same function the finalize
 * trigger calls, which is idempotent: an invoice that already carries a number
 * is returned unchanged, so a retry cannot renumber a document. A genuine
 * concurrent race is not papered over — the unique index on (invoice_id, action)
 * rejects the second insert, which fails the transaction and rolls the counter
 * back with it, so no number is lost and no silent misnumber occurs.
 */
export async function issueBirNumber(
  tx: BirTx,
  input: IssueBirNumberInput
): Promise<IssuedBirNumber> {
  const existing = await findIssuedBirNumber(tx, input.invoiceId);

  const rows = rowsOf(
    await tx.execute(sql`
      SELECT "bir_issue_invoice_number"(
        ${input.organizationId},
        ${input.invoiceId},
        ${input.issueDate ?? null}::date
      ) AS number
    `)
  );

  const number = rows.length === 0 ? null : String(rows[0].number);
  if (!number) {
    throw new Error(
      `BIR numbering returned no number for invoice ${input.invoiceId}`
    );
  }

  return { number, alreadyIssued: existing !== null };
}

/**
 * Cancel an issued invoice's number, recording why.
 *
 * Returns the retained number, or null when the invoice never had one (a draft
 * that never posted to the GL — nothing to cancel, and no register row is
 * written). The number itself is untouched: the series keeps its slot, which is
 * what "voided invoices retain their number" means.
 *
 * The actor is read from the session by `bir_current_actor()` — the same source
 * as the audit triggers — so a void performed by a script records NULL rather
 * than a guess.
 */
export async function voidBirNumber(
  tx: BirTx,
  input: { organizationId: string; invoiceId: string; reason: string }
): Promise<string | null> {
  const issued = await findIssuedBirNumber(tx, input.invoiceId);
  if (!issued) return null;

  const reason = input.reason?.trim();
  if (!reason) {
    // The route enforces this with a 400 before we get here; this is a backstop
    // so the invariant holds for any future caller (mirrors the CHECK on the
    // table). Failing here gives a clear message instead of a driver error.
    throw new Error(
      "A reason is required to void a BIR-numbered invoice (BIR cancellation must be explained)."
    );
  }

  await tx.execute(sql`
    INSERT INTO "bir_document_register"
      ("organization_id", "invoice_id", "bir_invoice_number", "action", "reason", "actor_id")
    VALUES (
      ${input.organizationId}, ${input.invoiceId}, ${issued}, 'VOID', ${reason},
      "bir_current_actor"()
    )
  `);

  return issued;
}
