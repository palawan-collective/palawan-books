/**
 * BIR invoice numbering.
 *
 * Numbering is enforced by a DATABASE TRIGGER (bir_issue_invoice_number_on_finalize,
 * drizzle/0007_bir_compliance.sql), not by application code, because five paths
 * post an invoice and a sixth could be added tomorrow. These tests therefore
 * mostly drive a raw `UPDATE invoice SET status = 'sent'` — the same statement a
 * Stripe sync or a maintenance script would run — and prove a number comes out.
 *
 * Properties asserted:
 *   1. Finalizing issues INV-{YYYY}-{000001}-style numbers per organization.
 *   2. A raw SQL update, with no application code involved, is still numbered.
 *   3. Concurrent finalizations are unique and consecutive (no duplicates/gaps).
 *   4. A rolled-back finalization does not burn a number.
 *   5. Status changes that do not issue allocate nothing.
 *   6. Re-posting an already-issued invoice never renumbers it.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import {
  insertInvoices,
  seedOrgWithContact,
  setupTestDb,
  teardownTestDb,
  type SeededOrg,
} from "../helpers/db";
import {
  appDb,
  closeAppDb,
  formatBirInvoiceNumber,
  getBirSequenceValue,
  withActor,
} from "../helpers/app-db";

let pool: Pool;
let org: SeededOrg;

/** insertInvoices() dates its rows 2026-01-15, so numbers are labelled 2026. */
const YEAR = 2026;

before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool);
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

function counterOf(birNumber: string): number {
  const match = /^INV-(\d{4})-(\d{6})$/.exec(birNumber);
  assert.ok(match, `unexpected BIR number format: ${birNumber}`);
  return Number(match[2]);
}

async function sequenceValue(organizationId: string): Promise<number> {
  return appDb.transaction((tx) => getBirSequenceValue(tx, organizationId));
}

async function issuedNumber(invoiceId: string): Promise<string | null> {
  const result = await pool.query<{ bir_invoice_number: string }>(
    `SELECT "bir_invoice_number" FROM "bir_document_register"
      WHERE "invoice_id" = $1 AND "action" = 'ISSUED'`,
    [invoiceId]
  );
  return result.rowCount === 0 ? null : result.rows[0].bir_invoice_number;
}

async function issuedRowCount(invoiceId: string): Promise<number> {
  const result = await pool.query<{ c: number }>(
    `SELECT count(*)::int AS c FROM "bir_document_register"
      WHERE "invoice_id" = $1 AND "action" = 'ISSUED'`,
    [invoiceId]
  );
  return result.rows[0].c;
}

/** The finalize transition, exactly as the send route performs it. */
async function finalizeThroughTrigger(invoiceId: string, actorId: string | null = null) {
  await withActor(actorId, "127.0.0.1", "bir-numbering-test", async (tx) => {
    await tx.execute(
      sql`UPDATE "invoice" SET "status" = 'sent', "sent_at" = now() WHERE "id" = ${invoiceId}`
    );
  });
}

test("finalizing an invoice issues the first number of a new organization", async () => {
  const fresh = await seedOrgWithContact(pool, "bir-seq-fresh");
  const [invoiceId] = await insertInvoices(pool, fresh, 1, "NUM-FIRST");

  await finalizeThroughTrigger(invoiceId, randomUUID());

  // Cross-checked against the TypeScript format spec: the SQL builds the string
  // with to_char/lpad, this asserts the two agree.
  assert.equal(await issuedNumber(invoiceId), formatBirInvoiceNumber(YEAR, 1));
  assert.equal(await sequenceValue(fresh.organizationId), 1);
});

test("a raw SQL update is numbered too — the database cannot be bypassed", async () => {
  // This is the point of moving numbering into a trigger. No route, no helper,
  // no actor: the statement a Stripe sync or a psql session would issue.
  const [invoiceId] = await insertInvoices(pool, org, 1, "NUM-BYPASS");
  const before = await sequenceValue(org.organizationId);

  await pool.query(`UPDATE "invoice" SET "status" = 'sent', "sent_at" = now() WHERE "id" = $1`, [
    invoiceId,
  ]);

  const number = await issuedNumber(invoiceId);
  assert.ok(number, "a document issued by raw SQL must still be numbered");
  assert.equal(counterOf(number), before + 1, "and must take the next number in the series");

  const actor = await pool.query<{ actor_id: string | null }>(
    `SELECT "actor_id" FROM "bir_document_register" WHERE "invoice_id" = $1 AND "action" = 'ISSUED'`,
    [invoiceId]
  );
  assert.equal(
    actor.rows[0].actor_id,
    null,
    "no session actor exists for a script — NULL, never a sentinel"
  );

  // The audit trail records the change as well, for the same reason.
  const audited = await pool.query(
    `SELECT 1 FROM "bir_audit_log" WHERE "entity_id" = $1 AND "action" = 'UPDATE'`,
    [invoiceId]
  );
  assert.equal(audited.rowCount, 1, "the raw update is audited");
});

test("concurrent finalizations get unique, consecutive numbers", async () => {
  const COUNT = 8;
  const ids = await insertInvoices(pool, org, COUNT, "NUM-CONC");
  assert.equal(ids.length, COUNT);

  const before = await sequenceValue(org.organizationId);

  // Eight transactions race for the same counter row. SELECT ... FOR UPDATE
  // serializes them; nothing else does.
  await Promise.all(ids.map((invoiceId) => finalizeThroughTrigger(invoiceId, randomUUID())));

  const numbers: string[] = [];
  for (const invoiceId of ids) {
    const number = await issuedNumber(invoiceId);
    assert.ok(number, `invoice ${invoiceId} was not numbered`);
    numbers.push(number);
    assert.equal(await issuedRowCount(invoiceId), 1);
  }

  assert.equal(new Set(numbers).size, COUNT, `duplicate numbers: ${numbers.join(", ")}`);

  const counters = numbers.map(counterOf).sort((a, b) => a - b);
  assert.deepEqual(
    counters,
    Array.from({ length: COUNT }, (_, i) => before + i + 1),
    `expected a gapless run after ${before}, got ${counters.join(", ")}`
  );
  assert.equal(await sequenceValue(org.organizationId), before + COUNT);
});

test("a rolled-back finalization does not burn a number", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "NUM-ROLLBACK");
  const before = await sequenceValue(org.organizationId);

  await assert.rejects(
    appDb.transaction(async (tx) => {
      await tx.execute(
        sql`UPDATE "invoice" SET "status" = 'sent', "sent_at" = now() WHERE "id" = ${invoiceId}`
      );
      throw new Error("simulated failure after the number was allocated");
    }),
    /simulated failure/
  );

  assert.equal(
    await sequenceValue(org.organizationId),
    before,
    "the counter must roll back with the transaction"
  );
  assert.equal(await issuedNumber(invoiceId), null, "no register row survives the rollback");

  // The invoice is still a draft, so finalizing it now takes that same number.
  await finalizeThroughTrigger(invoiceId, randomUUID());
  assert.equal(counterOf((await issuedNumber(invoiceId))!), before + 1);
});

test("status changes that do not issue allocate nothing", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "NUM-NOOP");
  const before = await sequenceValue(org.organizationId);

  // draft -> pending_approval is not an issuance.
  await pool.query(`UPDATE "invoice" SET "status" = 'pending_approval' WHERE "id" = $1`, [
    invoiceId,
  ]);
  // and an update that does not touch status at all is not either.
  await pool.query(`UPDATE "invoice" SET "reference" = 'untouched' WHERE "id" = $1`, [invoiceId]);

  assert.equal(await issuedNumber(invoiceId), null);
  assert.equal(await sequenceValue(org.organizationId), before);
});

test("re-posting an already-issued invoice never renumbers it", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "NUM-REPOST");
  await finalizeThroughTrigger(invoiceId, randomUUID());
  const first = await issuedNumber(invoiceId);
  const afterFirst = await sequenceValue(org.organizationId);

  // sent -> partial -> paid: two more status changes, both in the issued set.
  await pool.query(`UPDATE "invoice" SET "status" = 'partial' WHERE "id" = $1`, [invoiceId]);
  await pool.query(`UPDATE "invoice" SET "status" = 'paid' WHERE "id" = $1`, [invoiceId]);

  assert.equal(await issuedNumber(invoiceId), first, "the number must not change");
  assert.equal(await issuedRowCount(invoiceId), 1, "exactly one ISSUED row");
  assert.equal(
    await sequenceValue(org.organizationId),
    afterFirst,
    "and no further counter values were consumed"
  );
});
