/**
 * BIR void handling.
 *
 * A cancelled invoice keeps its number. The series is never renumbered, never
 * closes the gap and never hands a number back, so the register gains a VOID row
 * that supersedes the ISSUED one.
 *
 * Cancelling is enforced by a trigger (bir_void_invoice_number_on_void,
 * drizzle/0008_bir_void.sql), exactly as issuing is, so these tests drive a raw
 * `UPDATE invoice SET status = 'void'` — the statement a script or an
 * integration would run. The API-level rule that a *user* must supply a reason
 * is a separate concern and lives in tests/bir/roles.test.ts
 * (assertBirVoidAllowed); at the database level a missing reason records the
 * documented default rather than refusing to cancel.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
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
import {
  appDb,
  closeAppDb,
  setBirActor,
  setBirVoidReason,
} from "../helpers/app-db";

let pool: Pool;
let org: SeededOrg;

const REASON = "Guest cancelled the booking before arrival";
const DEFAULT_REASON = "Voided by system or script";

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

interface RegisterRow {
  action: string;
  bir_invoice_number: string;
  reason: string | null;
  actor_id: string | null;
}

async function registerRows(invoiceId: string): Promise<RegisterRow[]> {
  const result = await pool.query<RegisterRow>(
    `SELECT "action", "bir_invoice_number", "reason", "actor_id"
       FROM "bir_document_register" WHERE "invoice_id" = $1
      ORDER BY "created_at", "action"`,
    [invoiceId]
  );
  return result.rows;
}

/** Post an invoice: the issuance trigger gives it a number. */
async function finalize(invoiceId: string): Promise<void> {
  await pool.query(
    `UPDATE "invoice" SET "status" = 'sent', "sent_at" = now() WHERE "id" = $1`,
    [invoiceId]
  );
}

async function issuedNumber(invoiceId: string): Promise<string | null> {
  const rows = await registerRows(invoiceId);
  const issued = rows.find((row) => row.action === "ISSUED");
  return issued ? issued.bir_invoice_number : null;
}

test("a raw SQL void records the cancellation automatically", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-RAW");
  await finalize(invoiceId);
  const number = await issuedNumber(invoiceId);
  assert.ok(number, "the invoice should have been issued a number");

  // No route, no helper, no session: the statement a script would run.
  await pool.query(
    `UPDATE "invoice" SET "status" = 'void', "voided_at" = now() WHERE "id" = $1`,
    [invoiceId]
  );

  const rows = await registerRows(invoiceId);
  assert.equal(rows.length, 2, "ISSUED + VOID");
  assert.equal(rows[0].action, "ISSUED");
  assert.equal(rows[1].action, "VOID");
  assert.equal(rows[1].bir_invoice_number, number, "the VOID row keeps the SAME number");
  assert.equal(
    rows[1].reason,
    DEFAULT_REASON,
    "with no session reason, the documented default is recorded"
  );
  assert.equal(rows[1].actor_id, null, "no session actor => NULL, never a sentinel");
});

test("the canceller's reason and identity are recorded when the session provides them", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-REASON");
  await finalize(invoiceId);
  const actorId = randomUUID();

  // Exactly what the route does: both settings, then the status change, in ONE
  // transaction. A setting made in a separate transaction would be invisible.
  await appDb.transaction(async (tx) => {
    await setBirActor(tx, { userId: actorId });
    await setBirVoidReason(tx, REASON);
    await tx.execute(
      sql`UPDATE "invoice" SET "status" = 'void', "voided_at" = now() WHERE "id" = ${invoiceId}`
    );
  });

  const voidRow = (await registerRows(invoiceId)).find((row) => row.action === "VOID");
  assert.ok(voidRow, "the cancellation must be recorded");
  assert.equal(voidRow.reason, REASON, "the real reason must be recorded, not the default");
  assert.equal(voidRow.actor_id, actorId, "the canceller must be named");
});

test("a reason set outside the cancelling transaction is not picked up", async () => {
  // Guards the route against the easy mistake: setting the reason in its own
  // transaction. `is_local => true` means it is gone by the time the UPDATE runs.
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-LEAK");
  await finalize(invoiceId);

  await appDb.transaction((tx) => setBirVoidReason(tx, "reason from another transaction"));
  await pool.query(
    `UPDATE "invoice" SET "status" = 'void', "voided_at" = now() WHERE "id" = $1`,
    [invoiceId]
  );

  const voidRow = (await registerRows(invoiceId)).find((row) => row.action === "VOID");
  assert.equal(
    voidRow?.reason,
    DEFAULT_REASON,
    "the setting must not survive the transaction that made it"
  );
});

test("a voided number is retained and never reused", async () => {
  const [first] = await insertInvoices(pool, org, 1, "VOID-KEEP-A");
  const [second] = await insertInvoices(pool, org, 1, "VOID-KEEP-B");

  await finalize(first);
  const a = await issuedNumber(first);
  assert.ok(a);

  await pool.query(
    `UPDATE "invoice" SET "status" = 'void', "voided_at" = now() WHERE "id" = $1`,
    [first]
  );

  // The number is still the invoice's number after cancellation...
  assert.equal(await issuedNumber(first), a, "the ISSUED row is never removed or rewritten");

  await finalize(second);
  const b = await issuedNumber(second);
  assert.ok(b);
  assert.notEqual(b, a, "the voided number must not be reissued");
  assert.equal(
    counterOf(b),
    counterOf(a) + 1,
    "the series continues past the void; it does not close the gap"
  );
});

test("voiding an invoice that was never issued writes nothing", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-DRAFT");

  await pool.query(
    `UPDATE "invoice" SET "status" = 'void', "voided_at" = now() WHERE "id" = $1`,
    [invoiceId]
  );

  assert.equal(
    (await registerRows(invoiceId)).length,
    0,
    "a draft has no slot in the series, so there is nothing to cancel"
  );
});

test("voiding twice neither duplicates nor fails", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-TWICE");
  await finalize(invoiceId);

  const voidOnce = `UPDATE "invoice" SET "status" = 'void', "voided_at" = now() WHERE "id" = $1`;
  await pool.query(voidOnce, [invoiceId]);
  // The status does not change the second time round, and the function is
  // idempotent regardless: a duplicate would violate the unique
  // (invoice_id, action) index and abort the caller's transaction.
  await assert.doesNotReject(() => pool.query(voidOnce, [invoiceId]));

  const voids = (await registerRows(invoiceId)).filter((row) => row.action === "VOID");
  assert.equal(voids.length, 1, "exactly one VOID row");
});

test("the register is append-only", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-APPENDONLY");
  await finalize(invoiceId);

  const expectAppendOnly = (run: () => Promise<unknown>) =>
    assert.rejects(run, (err: NodeJS.ErrnoException) => {
      assert.equal(err.code, "P0001", `expected RAISE EXCEPTION, got ${err.code}`);
      assert.match(err.message, /append-only/);
      return true;
    });

  await expectAppendOnly(() =>
    pool.query(`UPDATE "bir_document_register" SET "bir_invoice_number" = 'INV-2026-999999'`)
  );
  await expectAppendOnly(() => pool.query(`DELETE FROM "bir_document_register"`));
  await expectAppendOnly(() => pool.query(`TRUNCATE "bir_document_register"`));

  const rows = await registerRows(invoiceId);
  assert.equal(rows.length, 1, "the ISSUED row survived every attempt");
  assert.match(rows[0].bir_invoice_number, /^INV-2026-\d{6}$/);
});

test("an issued invoice cannot be hard-deleted", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-HARDDELETE");
  await finalize(invoiceId);

  await assert.rejects(
    pool.query(`DELETE FROM "invoice" WHERE "id" = $1`, [invoiceId]),
    (err: NodeJS.ErrnoException) => {
      const cause = (err as { cause?: NodeJS.ErrnoException }).cause;
      const state = err.code ?? cause?.code;
      assert.equal(state, "23503", `expected FK violation, got ${state}`);
      assert.match(err.message, /bir_document_register/);
      return true;
    }
  );

  const still = await pool.query(`SELECT 1 FROM "invoice" WHERE "id" = $1`, [invoiceId]);
  assert.equal(still.rowCount, 1, "the issued invoice must still exist");
});

test("the void route sets the reason in the cancelling transaction", () => {
  // A tripwire, not a proof of behaviour: the route handler needs a running Next
  // server and an authenticated request, which this harness does not provide.
  // It catches the two ways this wiring can be broken — the setting moving to a
  // separate transaction, or the application going back to writing the register
  // row itself.
  const file = "app/api/v1/invoices/[id]/void/route.ts";
  const source = fs.readFileSync(path.join(process.cwd(), file), "utf8");

  assert.ok(
    source.includes("setBirActor(tx, actorFromRequest(request, ctx.userId))"),
    `${file} must set the session actor`
  );
  assert.ok(
    source.includes("setBirVoidReason(tx, voidReason)"),
    `${file} must set the void reason in the same transaction`
  );
  assert.ok(
    !source.includes("voidBirNumber("),
    `${file} must not write the register row itself — the void trigger does that`
  );
  assert.ok(
    source.includes("assertBirVoidAllowed(ctx,"),
    `${file} must enforce the role and reason rules`
  );

  // The setting and the status change must be in the same transaction block: the
  // reason is set before the UPDATE, and the UPDATE is inside db.transaction.
  const reasonAt = source.indexOf("setBirVoidReason(tx, voidReason)");
  const updateAt = source.indexOf('status: "void"');
  const txAt = source.indexOf("await db.transaction(async (tx) =>");
  assert.ok(txAt > -1 && txAt < reasonAt, "the reason must be set inside the transaction");
  assert.ok(reasonAt < updateAt, "the reason must be set BEFORE the status change");
});
