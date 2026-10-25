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

/*
 * Cancelling is NOT implemented here.
 *
 * VOID register rows are written by the `bir_void_invoice_number` SQL function,
 * fired by the cancel trigger in drizzle/0008_bir_void.sql, for the same reason
 * numbering lives in SQL: only the code path that remembered to call it would
 * cancel cleanly, and a script or integration setting status = 'void' directly
 * would leave the series unexplained. The reason travels in the `bir.void_reason`
 * session setting (see setBirVoidReason in ../audit/with-actor.ts).
 *
 * A programmatic caller that needs to cancel without a status change can call
 * `SELECT bir_void_invoice_number(org, invoice, reason)` directly — one
 * implementation, reachable both ways.
 */
