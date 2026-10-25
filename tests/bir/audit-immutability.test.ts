/**
 * Group A — `bir_audit_log` is append-only.
 *
 * Proves that an audit row cannot be changed or removed by UPDATE, DELETE or
 * TRUNCATE, and that the rows survive every attempt.
 *
 * The attempts run outside an explicit transaction (autocommit), so each one is
 * independent and a failure does not poison the next statement.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import {
  seedOrgWithContact,
  setupTestDb,
  teardownTestDb,
  type SeededOrg,
} from "../helpers/db";

let pool: Pool;
let org: SeededOrg;

const SQLSTATE_RAISE_EXCEPTION = "P0001";

before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool);
});

after(async () => {
  await teardownTestDb(pool);
});

async function insertAuditRow(): Promise<{ id: string; createdAt: Date }> {
  const result = await pool.query<{ id: string; created_at: Date }>(
    `INSERT INTO "bir_audit_log"
       ("organization_id", "entity_type", "entity_id", "action", "user_id", "before_json", "after_json")
     VALUES ($1, 'invoice', gen_random_uuid(), 'CREATE', NULL, NULL, '{"probe":true}'::jsonb)
     RETURNING "id", "created_at"`,
    [org.organizationId]
  );
  return { id: result.rows[0].id, createdAt: result.rows[0].created_at };
}

/** Assert a query fails with the append-only exception, not some other error. */
async function assertRejectedAsAppendOnly(run: () => Promise<unknown>) {
  await assert.rejects(run, (err: NodeJS.ErrnoException) => {
    assert.equal(
      err.code,
      SQLSTATE_RAISE_EXCEPTION,
      `expected SQLSTATE ${SQLSTATE_RAISE_EXCEPTION} (RAISE EXCEPTION), got ${err.code}: ${err.message}`
    );
    assert.match(err.message, /append-only/);
    return true;
  });
}

test("audit rows can be inserted", async () => {
  const row = await insertAuditRow();
  assert.ok(row.id);

  const found = await pool.query(
    `SELECT "id" FROM "bir_audit_log" WHERE "id" = $1`,
    [row.id]
  );
  assert.equal(found.rowCount, 1);
});

test("UPDATE on an audit row is rejected", async () => {
  const row = await insertAuditRow();

  await assertRejectedAsAppendOnly(() =>
    pool.query(`UPDATE "bir_audit_log" SET "action" = 'VOID' WHERE "id" = $1`, [
      row.id,
    ])
  );
  await assertRejectedAsAppendOnly(() =>
    pool.query(`UPDATE "bir_audit_log" SET "after_json" = NULL`)
  );
});

test("DELETE on an audit row is rejected", async () => {
  const row = await insertAuditRow();

  await assertRejectedAsAppendOnly(() =>
    pool.query(`DELETE FROM "bir_audit_log" WHERE "id" = $1`, [row.id])
  );
  await assertRejectedAsAppendOnly(() => pool.query(`DELETE FROM "bir_audit_log"`));
});

test("TRUNCATE on the audit log is rejected", async () => {
  await insertAuditRow();
  await assertRejectedAsAppendOnly(() => pool.query(`TRUNCATE "bir_audit_log"`));
  // A bare TRUNCATE ... CASCADE must not sneak past the statement trigger either.
  await assertRejectedAsAppendOnly(() =>
    pool.query(`TRUNCATE "bir_audit_log" CASCADE`)
  );
});

test("rows are byte-for-byte intact after every mutation attempt", async () => {
  const row = await insertAuditRow();
  const before = await pool.query(
    `SELECT "id", "organization_id", "entity_type", "entity_id", "action",
            "user_id", "before_json", "after_json", "created_at"
       FROM "bir_audit_log" WHERE "id" = $1`,
    [row.id]
  );

  await assertRejectedAsAppendOnly(() =>
    pool.query(`UPDATE "bir_audit_log" SET "action" = 'DELETE' WHERE "id" = $1`, [
      row.id,
    ])
  );
  await assertRejectedAsAppendOnly(() =>
    pool.query(`DELETE FROM "bir_audit_log" WHERE "id" = $1`, [row.id])
  );
  await assertRejectedAsAppendOnly(() => pool.query(`TRUNCATE "bir_audit_log"`));

  const after = await pool.query(
    `SELECT "id", "organization_id", "entity_type", "entity_id", "action",
            "user_id", "before_json", "after_json", "created_at"
       FROM "bir_audit_log" WHERE "id" = $1`,
    [row.id]
  );

  assert.equal(after.rowCount, 1, "the audit row must still exist");
  assert.deepEqual(after.rows[0], before.rows[0], "the audit row must be unchanged");
});

test("the immutability is enforced by the database, not by convention", async () => {
  const triggers = await pool.query<{ tgname: string; enabled: string }>(
    `SELECT t.tgname,
            t.tgenabled AS enabled
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
      WHERE c.relname = 'bir_audit_log'
        AND NOT t.tgisinternal
      ORDER BY t.tgname`
  );

  const byName = new Map(triggers.rows.map((r) => [r.tgname, r.enabled]));
  assert.ok(byName.has("bir_audit_log_block_row_mutation"), "row-level guard missing");
  assert.ok(byName.has("bir_audit_log_block_truncate"), "truncate guard missing");
  // 'O' = enabled, fires in origin mode. Anything else means it was disabled.
  for (const [name, enabled] of byName) {
    assert.equal(enabled, "O", `trigger ${name} is not enabled (tgenabled=${enabled})`);
  }
});
