/**
 * Actor attribution.
 *
 * The audit triggers copy `bir.actor_id` / `bir.ip_address` / `bir.user_agent`
 * from the session onto every row they write. This proves the three things that
 * makes trustworthy:
 *   1. `withActor` is what populates them, through a real finalize.
 *   2. Without it the actor is NULL — not a sentinel, not the previous user.
 *   3. The setting is transaction-scoped, so it cannot leak to the next request
 *      that borrows the same pooled connection.
 *   4. A malformed actor id degrades to NULL instead of blocking the invoice.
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
import { appDb, closeAppDb, withActor } from "../helpers/app-db";

let pool: Pool;
let org: SeededOrg;


before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool);
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

interface AuditRow {
  action: string;
  user_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  after_json: Record<string, unknown> | null;
}

async function auditRowsFor(invoiceId: string, action: string): Promise<AuditRow[]> {
  const result = await pool.query<AuditRow>(
    `SELECT "action", "user_id", "ip_address", "user_agent", "after_json"
       FROM "bir_audit_log"
      WHERE "entity_id" = $1 AND "action" = $2
      ORDER BY "created_at"`,
    [invoiceId, action]
  );
  return result.rows;
}

test("withActor attributes a finalize in both the audit log and the register", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "ACTOR-FINALIZE");
  const actorId = randomUUID();

  // The real finalize: a status change. The trigger issues the number, and the
  // session actor set by withActor is picked up by both the audit trigger and
  // the numbering function.
  await withActor(actorId, "203.0.113.7", "bir-actor-test/1.0", async (tx) => {
    await tx.execute(
      sql`UPDATE "invoice" SET "status" = 'sent', "sent_at" = now() WHERE "id" = ${invoiceId}`
    );
  });

  const register = await pool.query<{ bir_invoice_number: string; actor_id: string | null }>(
    `SELECT "bir_invoice_number", "actor_id" FROM "bir_document_register"
      WHERE "invoice_id" = $1 AND "action" = 'ISSUED'`,
    [invoiceId]
  );
  assert.equal(register.rowCount, 1, "finalizing must issue a number");
  assert.match(register.rows[0].bir_invoice_number, /^INV-\d{4}-\d{6}$/);
  assert.equal(register.rows[0].actor_id, actorId, "the register names who issued it");

  const updates = await auditRowsFor(invoiceId, "UPDATE");
  assert.equal(updates.length, 1, "the status change must be audited");
  assert.equal(updates[0].user_id, actorId, "the audit row must name the caller");
  assert.equal(updates[0].ip_address, "203.0.113.7");
  assert.equal(updates[0].user_agent, "bir-actor-test/1.0");
  assert.equal(updates[0].after_json?.status, "sent");

  // The CREATE row, written before the actor existed, stays NULL. Attribution is
  // per-transaction, not retroactive.
  const creates = await auditRowsFor(invoiceId, "CREATE");
  assert.equal(creates.length, 1);
  assert.equal(creates[0].user_id, null);
});

test("without an actor the audit row records NULL, never a sentinel", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "ACTOR-NONE");

  // No withActor, no session variable — how scripts, psql and bulk imports write.
  await pool.query(`UPDATE "invoice" SET "reference" = 'no-actor' WHERE "id" = $1`, [
    invoiceId,
  ]);

  const updates = await auditRowsFor(invoiceId, "UPDATE");
  assert.equal(updates.length, 1);
  assert.equal(updates[0].user_id, null);
  assert.equal(updates[0].ip_address, null);
  assert.equal(updates[0].user_agent, null);
});

test("the actor setting does not leak to the next statement on the connection", async () => {
  // Deterministic leak test on ONE physical connection: the whole design rests on
  // `is_local => true` reverting at COMMIT. If it did not, the next request to
  // reuse this connection would have its changes attributed to this user.
  const actorId = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`select set_config('bir.actor_id', $1, true)`, [actorId]);

    const inside = await client.query<{ v: string }>(
      `select current_setting('bir.actor_id', true) as v`
    );
    assert.equal(inside.rows[0].v, actorId, "the setting applies inside the transaction");

    await client.query("COMMIT");

    const after = await client.query<{ v: string | null }>(
      `select current_setting('bir.actor_id', true) as v`
    );
    assert.ok(
      after.rows[0].v === null || after.rows[0].v === "",
      `the setting must be cleared at COMMIT, got ${JSON.stringify(after.rows[0].v)}`
    );
  } finally {
    client.release();
  }
});

test("withActor rolls back and rethrows when the callback fails", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "ACTOR-ROLLBACK");
  const actorId = randomUUID();

  await assert.rejects(
    withActor(actorId, null, null, async (tx) => {
      await tx.execute(sql`UPDATE "invoice" SET "reference" = 'should-not-stick' WHERE "id" = ${invoiceId}`);
      throw new Error("callback failed");
    }),
    /callback failed/
  );

  const invoice = await pool.query<{ reference: string | null }>(
    `SELECT "reference" FROM "invoice" WHERE "id" = $1`,
    [invoiceId]
  );
  assert.equal(invoice.rows[0].reference, null, "the write must be rolled back");

  const updates = await auditRowsFor(invoiceId, "UPDATE");
  assert.equal(updates.length, 0, "a rolled-back change leaves no audit row");
});

test("a malformed actor id is ignored rather than blocking the invoice", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "ACTOR-MALFORMED");

  await appDb.transaction(async (tx) => {
    await tx.execute(sql`select set_config('bir.actor_id', 'not-a-uuid', true)`);
    await tx.execute(
      sql`UPDATE "invoice" SET "reference" = 'malformed-actor' WHERE "id" = ${invoiceId}`
    );
  });

  const invoice = await pool.query<{ reference: string | null }>(
    `SELECT "reference" FROM "invoice" WHERE "id" = $1`,
    [invoiceId]
  );
  assert.equal(
    invoice.rows[0].reference,
    "malformed-actor",
    "a bad actor id must not stop the business write"
  );

  const updates = await auditRowsFor(invoiceId, "UPDATE");
  assert.equal(updates.length, 1, "the change is still audited");
  assert.equal(updates[0].user_id, null, "an unparseable actor is recorded as NULL");
});
