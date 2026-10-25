/**
 * The property the whole BIR audit trail rests on:
 * the audit write is in the SAME transaction as the business write.
 *
 * How this is proven (and why the proof is not circular)
 * ------------------------------------------------------
 * The audit row is written by an AFTER trigger on `invoice`, which by definition
 * runs inside the transaction of the statement that fired it. To demonstrate
 * that this really is a single atomic unit — rather than two independent writes
 * that merely usually both succeed — the audit write is made to FAIL, and we
 * assert that the invoice write disappears with it:
 *
 *   Two non-superuser roles are created. Both may INSERT/UPDATE `invoice`.
 *   Only one of them may INSERT `bir_audit_log`.
 *
 *   1. Mutation as `bir_test_noaudit`  -> audit insert denied (SQLSTATE 42501)
 *      => the statement fails, and the invoice is NOT there afterwards.
 *   2. Same mutation as `bir_test_withaudit` -> succeeds, and exactly one audit
 *      row appears. This is the control: it shows the only thing that changed
 *      between the failing and the succeeding run was the ability to write the
 *      audit row. So the failure in (1) was caused by the audit write itself,
 *      not by some unrelated privilege problem.
 *   3. An UPDATE is checked the same way, so the guarantee is not insert-only.
 *
 * The roles are non-superusers on purpose: a superuser ignores privilege checks,
 * so revoking a grant would prove nothing.
 *
 * Nothing here is relaxed to make the test pass. If the audit write were ever
 * moved out of the trigger (e.g. into a fire-and-forget application call path),
 * step (1) would stop failing and this test would fail.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import {
  insertInvoices,
  seedOrgWithContact,
  setupTestDb,
  teardownTestDb,
  type SeededOrg,
} from "../helpers/db";

const DENIED_ROLE = "bir_test_noaudit";
const ALLOWED_ROLE = "bir_test_withaudit";
const SQLSTATE_INSUFFICIENT_PRIVILEGE = "42501";

let pool: Pool;
let org: SeededOrg;

before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool);

  // Cluster-level objects: they survive a schema reset, so create them once and
  // grant the current schema's privileges explicitly each run.
  for (const role of [DENIED_ROLE, ALLOWED_ROLE]) {
    await pool.query(`
      DO $do$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN
          CREATE ROLE ${role} NOLOGIN;
        END IF;
      END
      $do$
    `);
  }

  // Both roles may read/write the business tables.
  await pool.query(`GRANT USAGE ON SCHEMA "public" TO ${DENIED_ROLE}, ${ALLOWED_ROLE}`);
  await pool.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON "invoice" TO ${DENIED_ROLE}, ${ALLOWED_ROLE}`
  );
  await pool.query(
    `GRANT SELECT ON "contact", "organization" TO ${DENIED_ROLE}, ${ALLOWED_ROLE}`
  );

  // The AT_INSERT audit grant is what separates the two roles.
  await pool.query(`REVOKE ALL ON "bir_audit_log" FROM ${DENIED_ROLE}`);
  await pool.query(`GRANT SELECT, INSERT ON "bir_audit_log" TO ${ALLOWED_ROLE}`);
});

after(async () => {
  await teardownTestDb(pool);
});

const INSERT_INVOICE = `
  INSERT INTO "invoice"
    ("organization_id", "contact_id", "invoice_number", "issue_date", "due_date")
  VALUES ($1, $2, $3, DATE '2026-01-15', DATE '2026-02-15')
  RETURNING "id"
`;

/**
 * Run `mutate` inside a transaction under `role`, then attempt a COMMIT exactly
 * as an application would. Returns the outcome of the statement and the command
 * tag the COMMIT produced.
 */
async function commitAs(
  role: string,
  mutate: (query: (sql: string, params?: unknown[]) => Promise<unknown>) => Promise<unknown>
): Promise<{ error: { code?: string; message: string } | null; commitTag: string }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL ROLE ${role}`);

    let error: { code?: string; message: string } | null = null;
    try {
      await mutate((sql, params) => client.query(sql, params));
    } catch (err) {
      error = err as { code?: string; message: string };
    }

    // COMMIT on an aborted transaction is itself a no-op ROLLBACK in Postgres —
    // it does not error. That is precisely the dangerous case under audit, so it
    // is asserted rather than assumed.
    const commit = await client.query<never>("COMMIT");
    return { error, commitTag: commit.command };
  } finally {
    client.release();
  }
}

test("an invoice insert whose audit write fails is rolled back too", async () => {
  const invoiceNumber = `TX-DENIED-${Date.now()}`;

  const { error, commitTag } = await commitAs(DENIED_ROLE, (query) =>
    query(INSERT_INVOICE, [org.organizationId, org.contactId, invoiceNumber])
  );

  assert.ok(error, "the insert should have failed because the audit write was denied");
  assert.equal(
    error.code,
    SQLSTATE_INSUFFICIENT_PRIVILEGE,
    `expected ${SQLSTATE_INSUFFICIENT_PRIVILEGE} from the audit insert, got ${error.code}: ${error.message}`
  );
  // Specificity matters: the error must come from bir_audit_log, not from the
  // invoice insert itself being unauthorised.
  assert.match(error.message, /bir_audit_log/);
  assert.doesNotMatch(error.message, /permission denied for table invoice/);
  assert.equal(commitTag, "ROLLBACK", "COMMIT on the aborted transaction must roll back");

  const invoices = await pool.query(
    `SELECT "id" FROM "invoice" WHERE "invoice_number" = $1`,
    [invoiceNumber]
  );
  assert.equal(invoices.rowCount, 0, "the invoice must not exist: the transaction rolled back");

  const audit = await pool.query(
    `SELECT "id" FROM "bir_audit_log" WHERE "entity_type" = 'invoice' AND "after_json"->>'invoice_number' = $1`,
    [invoiceNumber]
  );
  assert.equal(audit.rowCount, 0, "no audit row may survive a rolled-back mutation");
});

test("control: the identical insert succeeds once the audit write is permitted", async () => {
  const invoiceNumber = `TX-ALLOWED-${Date.now()}`;

  const { error, commitTag } = await commitAs(ALLOWED_ROLE, (query) =>
    query(INSERT_INVOICE, [org.organizationId, org.contactId, invoiceNumber])
  );

  assert.equal(error, null, `insert should succeed, got: ${error?.message}`);
  assert.equal(commitTag, "COMMIT");

  const invoices = await pool.query<{ id: string }>(
    `SELECT "id" FROM "invoice" WHERE "invoice_number" = $1`,
    [invoiceNumber]
  );
  assert.equal(invoices.rowCount, 1, "the invoice must be committed");

  const audit = await pool.query<{ action: string; user_id: string | null }>(
    `SELECT "action", "user_id" FROM "bir_audit_log"
      WHERE "entity_type" = 'invoice' AND "entity_id" = $1`,
    [invoices.rows[0].id]
  );
  assert.equal(audit.rowCount, 1, "exactly one audit row must accompany the invoice");
  assert.equal(audit.rows[0].action, "CREATE");
  assert.equal(
    audit.rows[0].user_id,
    null,
    "no session actor was set, so the actor must be NULL — never a sentinel"
  );
});

test("an invoice update whose audit write fails is rolled back too", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "TX-UPDATE");
  const original = await pool.query<{ reference: string | null }>(
    `SELECT "reference" FROM "invoice" WHERE "id" = $1`,
    [invoiceId]
  );
  assert.equal(original.rows[0].reference, null);

  const { error, commitTag } = await commitAs(DENIED_ROLE, (query) =>
    query(`UPDATE "invoice" SET "reference" = 'tampered' WHERE "id" = $1`, [invoiceId])
  );

  assert.ok(error, "the update should have failed because the audit write was denied");
  assert.equal(error.code, SQLSTATE_INSUFFICIENT_PRIVILEGE);
  assert.match(error.message, /bir_audit_log/);
  assert.equal(commitTag, "ROLLBACK");

  const afterAttempt = await pool.query<{ reference: string | null }>(
    `SELECT "reference" FROM "invoice" WHERE "id" = $1`,
    [invoiceId]
  );
  assert.equal(
    afterAttempt.rows[0].reference,
    null,
    "the update must have been rolled back with the failed audit write"
  );

  // The original insert still has exactly one audit row; the failed update added none.
  const audit = await pool.query(
    `SELECT "action" FROM "bir_audit_log" WHERE "entity_id" = $1`,
    [invoiceId]
  );
  assert.equal(audit.rowCount, 1);
  assert.equal(audit.rows[0].action, "CREATE");
});

test("a mutation is only recorded once it is committed", async () => {
  const invoiceNumber = `TX-UNCOMMITTED-${Date.now()}`;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(INSERT_INVOICE, [
      org.organizationId,
      org.contactId,
      invoiceNumber,
    ]);

    // Visible inside the transaction...
    const inside = await client.query(
      `SELECT 1 FROM "bir_audit_log" WHERE "after_json"->>'invoice_number' = $1`,
      [invoiceNumber]
    );
    assert.equal(inside.rowCount, 1, "the audit row must be visible inside the transaction");

    await client.query("ROLLBACK");
  } finally {
    client.release();
  }

  // ...and gone after a rollback. The audit trail describes committed reality.
  const outside = await pool.query(
    `SELECT 1 FROM "bir_audit_log" WHERE "after_json"->>'invoice_number' = $1`,
    [invoiceNumber]
  );
  assert.equal(outside.rowCount, 0, "a rolled-back mutation must leave no audit row");
});
