/**
 * Group B — the audit trail actually covers the core accounting tables.
 *
 * Three kinds of assertion:
 *   1. Structural — all three tables carry the trigger.
 *   2. Behavioural — CREATE / UPDATE / DELETE are recorded with correct
 *      before/after images, and a multi-row INSERT produces one row per row.
 *   3. Static — no application code writes to `bir_audit_log` (the database is
 *      the only writer), and no BIR module uses dubbl's app-level `logAudit`.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Pool } from "pg";
import {
  insertInvoices,
  seedOrgWithContact,
  setupTestDb,
  teardownTestDb,
  type SeededOrg,
} from "../helpers/db";

let pool: Pool;
let org: SeededOrg;

before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool);
});

after(async () => {
  await teardownTestDb(pool);
});

// ---------------------------------------------------------------------------
// 1. Structural
// ---------------------------------------------------------------------------

test("every audited table carries the row-change trigger", async () => {
  const expected: Record<string, string> = {
    invoice: "bir_audit_invoice_change",
    bill: "bir_audit_bill_change",
    journal_entry: "bir_audit_journal_entry_change",
  };

  for (const [table, trigger] of Object.entries(expected)) {
    const found = await pool.query<{ tgname: string; tgenabled: string }>(
      `SELECT t.tgname, t.tgenabled
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
        WHERE c.relname = $1 AND t.tgname = $2 AND NOT t.tgisinternal`,
      [table, trigger]
    );
    assert.equal(found.rowCount, 1, `${table} is missing trigger ${trigger}`);
    assert.equal(found.rows[0].tgenabled, "O", `${trigger} is disabled`);
  }
});

// ---------------------------------------------------------------------------
// 2. Behavioural
// ---------------------------------------------------------------------------

test("a single invoice insert writes one CREATE row with an after image", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "COV-CREATE");

  const audit = await pool.query<{
    action: string;
    entity_type: string;
    entity_id: string;
    organization_id: string;
    user_id: string | null;
    before_json: Record<string, unknown> | null;
    after_json: Record<string, unknown>;
  }>(
    `SELECT "action", "entity_type", "entity_id", "organization_id", "user_id",
            "before_json", "after_json"
       FROM "bir_audit_log" WHERE "entity_id" = $1`,
    [invoiceId]
  );

  assert.equal(audit.rowCount, 1);
  const row = audit.rows[0];
  assert.equal(row.action, "CREATE");
  assert.equal(row.entity_type, "invoice");
  assert.equal(row.entity_id, invoiceId);
  assert.equal(row.organization_id, org.organizationId);
  assert.equal(row.before_json, null, "CREATE must have no before image");
  assert.equal(row.after_json.id, invoiceId, "after image must be the inserted row");
  assert.equal(row.after_json.organization_id, org.organizationId);
  assert.equal(row.user_id, null, "no session actor set => NULL, never a sentinel");
});

test("an update writes an UPDATE row carrying both images", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "COV-UPDATE");

  await pool.query(`UPDATE "invoice" SET "reference" = 'PO-123' WHERE "id" = $1`, [
    invoiceId,
  ]);

  const audit = await pool.query<{
    action: string;
    before_json: Record<string, unknown> | null;
    after_json: Record<string, unknown>;
  }>(
    `SELECT "action", "before_json", "after_json"
       FROM "bir_audit_log" WHERE "entity_id" = $1 AND "action" = 'UPDATE'`,
    [invoiceId]
  );

  assert.equal(audit.rowCount, 1);
  assert.equal(audit.rows[0].before_json?.reference, null, "before image predates the change");
  assert.equal(audit.rows[0].after_json.reference, "PO-123", "after image shows the change");
});

test("a hard delete writes a DELETE row with only a before image", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "COV-DELETE");

  await pool.query(`DELETE FROM "invoice" WHERE "id" = $1`, [invoiceId]);

  const audit = await pool.query<{
    action: string;
    before_json: Record<string, unknown> | null;
    after_json: Record<string, unknown> | null;
  }>(
    `SELECT "action", "before_json", "after_json"
       FROM "bir_audit_log" WHERE "entity_id" = $1 AND "action" = 'DELETE'`,
    [invoiceId]
  );

  assert.equal(audit.rowCount, 1);
  assert.equal(audit.rows[0].after_json, null, "DELETE must have no after image");
  assert.equal(audit.rows[0].before_json?.id, invoiceId);
});

test("a multi-row insert fires the trigger once per row", async () => {
  const before = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM "bir_audit_log"`
  );

  // Three invoices in ONE statement — the classic case where an app-level audit
  // call records one entry for the whole batch, or none at all.
  const ids = await insertInvoices(pool, org, 3, "COV-BULK");
  assert.equal(ids.length, 3);

  const audit = await pool.query<{ entity_id: string }>(
    `SELECT "entity_id" FROM "bir_audit_log"
      WHERE "entity_id" = ANY($1::uuid[]) AND "action" = 'CREATE'`,
    [ids]
  );
  assert.equal(audit.rowCount, 3, "one audit row per inserted invoice");
  assert.deepEqual(
    new Set(audit.rows.map((r) => r.entity_id)),
    new Set(ids)
  );

  const after = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM "bir_audit_log"`
  );
  assert.equal(
    Number(after.rows[0].count) - Number(before.rows[0].count),
    3,
    "exactly three audit rows were added"
  );
});

test("bills and journal entries are covered too", async () => {
  const bill = await pool.query<{ id: string }>(
    `INSERT INTO "bill" ("organization_id", "contact_id", "bill_number", "issue_date", "due_date")
     VALUES ($1, $2, $3, DATE '2026-01-15', DATE '2026-02-15') RETURNING "id"`,
    [org.organizationId, org.contactId, `COV-BILL-${Date.now()}`]
  );
  const entry = await pool.query<{ id: string }>(
    `INSERT INTO "journal_entry" ("organization_id", "entry_number", "date", "description")
     VALUES ($1, 1, DATE '2026-01-15', 'BIR coverage probe') RETURNING "id"`,
    [org.organizationId]
  );

  for (const [entityType, id] of [
    ["bill", bill.rows[0].id],
    ["journal_entry", entry.rows[0].id],
  ] as const) {
    const audit = await pool.query<{ entity_type: string; action: string }>(
      `SELECT "entity_type", "action" FROM "bir_audit_log" WHERE "entity_id" = $1`,
      [id]
    );
    assert.equal(audit.rowCount, 1, `${entityType} insert was not audited`);
    assert.equal(audit.rows[0].entity_type, entityType);
    assert.equal(audit.rows[0].action, "CREATE");
  }
});

// ---------------------------------------------------------------------------
// 3. Static — no application code writes to the audit log
// ---------------------------------------------------------------------------

const REPO_ROOT = process.cwd();
/** Directories that contain application code (not tests, not the migration). */
const SOURCE_DIRS = ["app", "lib", "scripts", "trigger"];

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mts|js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test("no application code writes to bir_audit_log — the database is the only writer", () => {
  // The audit trail is only trustworthy if the trigger is the sole author.
  // These patterns are the ways code could try to forge or erase history.
  const forbidden = [
    /UPDATE\s+"?bir_audit_log"?/i,
    /DELETE\s+FROM\s+"?bir_audit_log"?/i,
    /TRUNCATE\s+"?bir_audit_log"?/i,
    /INSERT\s+INTO\s+"?bir_audit_log"?/i,
    /\bupdate\s*\(\s*birAuditLog\s*\)/,
    /\bdelete\s*\(\s*birAuditLog\s*\)/,
    /\binsert\s*\(\s*birAuditLog\s*\)/,
  ];

  const offenders: string[] = [];
  for (const dir of SOURCE_DIRS) {
    for (const file of walk(path.join(REPO_ROOT, dir))) {
      const source = fs.readFileSync(file, "utf8");
      for (const pattern of forbidden) {
        if (pattern.test(source)) {
          offenders.push(`${path.relative(REPO_ROOT, file)} matches ${pattern}`);
        }
      }
    }
  }

  assert.deepEqual(
    offenders,
    [],
    `bir_audit_log must only be written by the 0005_bir.sql trigger:\n${offenders.join("\n")}`
  );
});

test("BIR modules never use dubbl's app-level logAudit", (t) => {
  // Constraint: the BIR trail must not be a second writer into `audit_log`, and
  // BIR code must not depend on the app-level helper (best-effort, mutable,
  // plan-windowed). lib/bir/ does not exist yet — it lands with Commit 1.2 — so
  // this test is a tripwire that activates the moment it does.
  const birDir = path.join(REPO_ROOT, "lib", "bir");
  if (!fs.existsSync(birDir)) {
    t.diagnostic("lib/bir/ does not exist yet — logAudit tripwire is dormant");
  }

  const offenders: string[] = [];
  for (const file of walk(birDir)) {
    const source = fs.readFileSync(file, "utf8");
    // A CALL, not a mention: `logAudit(` — comments may legitimately discuss why
    // that helper is not used here (as with-actor.ts does), and a bare-word match
    // turns documentation into a false failure.
    if (/\blogAudit\s*\(/.test(source)) {
      offenders.push(`${path.relative(REPO_ROOT, file)} calls logAudit`);
    }
    if (/from\s+["'](?:@\/lib\/api\/audit|\.\.\/api\/audit)["']/.test(source)) {
      offenders.push(`${path.relative(REPO_ROOT, file)} imports @/lib/api/audit`);
    }
  }

  assert.deepEqual(offenders, []);
});
