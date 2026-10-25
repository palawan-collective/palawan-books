/**
 * BIR void handling.
 *
 * A cancelled invoice keeps its number. The series is never renumbered, never
 * closes the gap and never hands a number back, so the register gains a VOID row
 * that supersedes the ISSUED one. These tests prove that, plus the two
 * database-level guarantees that back it up: the register is append-only, and an
 * issued invoice can no longer be hard-deleted.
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
import {
  appDb,
  closeAppDb,
  findIssuedBirNumber,
  issueBirNumber,
  voidBirNumber,
} from "../helpers/app-db";

let pool: Pool;
let org: SeededOrg;

const ISSUE_DATE = "2026-01-15";
const REASON = "Guest cancelled the booking before arrival";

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

/**
 * SQLSTATE of an error, whether it came from the raw pg driver or through
 * drizzle (which wraps errors from tx.execute in DrizzleQueryError, putting the
 * driver error on `cause`).
 */
function sqlState(err: unknown): string | undefined {
  const direct = (err as NodeJS.ErrnoException | undefined)?.code;
  const cause = (err as { cause?: NodeJS.ErrnoException } | undefined)?.cause?.code;
  return direct ?? cause;
}

async function issue(invoiceId: string): Promise<string> {
  const result = await appDb.transaction((tx) =>
    issueBirNumber(tx, { organizationId: org.organizationId, invoiceId, issueDate: ISSUE_DATE })
  );
  return result.number;
}

async function registerRows(invoiceId: string) {
  const result = await pool.query<{
    action: string;
    bir_invoice_number: string;
    reason: string | null;
  }>(
    `SELECT "action", "bir_invoice_number", "reason" FROM "bir_document_register"
      WHERE "invoice_id" = $1 ORDER BY "created_at", "action"`,
    [invoiceId]
  );
  return result.rows;
}

test("voiding retains the number and records a VOID row with the reason", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-KEEP");
  const number = await issue(invoiceId);

  const voided = await appDb.transaction((tx) =>
    voidBirNumber(tx, { organizationId: org.organizationId, invoiceId, reason: REASON })
  );

  assert.equal(voided, number, "the void must report the retained number");

  const rows = await registerRows(invoiceId);
  assert.equal(rows.length, 2, "ISSUED + VOID");
  assert.equal(rows[0].action, "ISSUED");
  assert.equal(rows[1].action, "VOID");
  assert.equal(rows[1].bir_invoice_number, number, "the VOID row carries the SAME number");
  assert.equal(rows[1].reason, REASON, "the cancellation reason is recorded");

  // The number is still the invoice's number after cancellation.
  const stillIssued = await appDb.transaction((tx) => findIssuedBirNumber(tx, invoiceId));
  assert.equal(stillIssued, number);
});

test("a voided number is never reused for the next invoice", async () => {
  const [first] = await insertInvoices(pool, org, 1, "VOID-REUSE-A");
  const [second] = await insertInvoices(pool, org, 1, "VOID-REUSE-B");

  const a = await issue(first);
  await appDb.transaction((tx) =>
    voidBirNumber(tx, { organizationId: org.organizationId, invoiceId: first, reason: REASON })
  );
  const b = await issue(second);

  assert.notEqual(b, a, "the voided number must not be reissued");
  assert.equal(
    counterOf(b),
    counterOf(a) + 1,
    "the series continues past the void; it does not close the gap"
  );
});

test("voiding an invoice that was never issued writes nothing", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-DRAFT");

  const voided = await appDb.transaction((tx) =>
    voidBirNumber(tx, { organizationId: org.organizationId, invoiceId, reason: REASON })
  );

  assert.equal(voided, null, "a draft has no number to cancel");
  assert.equal((await registerRows(invoiceId)).length, 0, "no register row for a draft void");
});

test("a reason is required to cancel a numbered invoice", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-NOREASON");
  await issue(invoiceId);

  await assert.rejects(
    appDb.transaction((tx) =>
      voidBirNumber(tx, { organizationId: org.organizationId, invoiceId, reason: "   " })
    ),
    /reason is required/i
  );

  const rows = await registerRows(invoiceId);
  assert.equal(rows.length, 1, "the failed void must leave only the ISSUED row");
  assert.equal(rows[0].action, "ISSUED");
});

test("an invoice cannot be voided twice", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-TWICE");
  await issue(invoiceId);
  await appDb.transaction((tx) =>
    voidBirNumber(tx, { organizationId: org.organizationId, invoiceId, reason: REASON })
  );

  await assert.rejects(
    appDb.transaction((tx) =>
      voidBirNumber(tx, { organizationId: org.organizationId, invoiceId, reason: "again" })
    ),
    (err: NodeJS.ErrnoException) => {
      // drizzle wraps driver errors raised by tx.execute() in DrizzleQueryError,
      // so when the query goes through the app's `db` the SQLSTATE is on `cause`.
      const state = sqlState(err);
      assert.equal(state, "23505", `expected unique violation, got ${state}`);
      return true;
    }
  );
});

test("the register is append-only", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "VOID-APPENDONLY");
  await issue(invoiceId);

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
  await issue(invoiceId);

  await assert.rejects(
    pool.query(`DELETE FROM "invoice" WHERE "id" = $1`, [invoiceId]),
    (err: NodeJS.ErrnoException) => {
      const state = sqlState(err);
      assert.equal(state, "23503", `expected FK violation, got ${state}`);
      assert.match(err.message, /bir_document_register/);
      return true;
    }
  );

  const still = await pool.query(`SELECT 1 FROM "invoice" WHERE "id" = $1`, [invoiceId]);
  assert.equal(still.rowCount, 1, "the issued invoice must still exist");
});

test("the send and void routes are wired to the register", () => {
  // A tripwire, not a proof of behaviour: the route handlers need a running Next
  // server and an authenticated request, which this harness does not provide.
  // This catches the hook being dropped, not the hook being wrong.
  const source = (file: string) =>
    fs.readFileSync(path.join(process.cwd(), file), "utf8");

  const send = source("app/api/v1/invoices/[id]/send/route.ts");
  const sendFile = "app/api/v1/invoices/[id]/send/route.ts";

  // Issuing is the trigger's job now, so the send route must NOT allocate a
  // number itself — it must set the actor the trigger reads, and enforce the
  // Bookkeeper rule.
  assert.ok(
    send.includes("setBirActor(tx, actorFromRequest(request, ctx.userId))"),
    `${sendFile} must set the session actor the finalize trigger reads`
  );
  assert.ok(
    send.includes('requireBirRole(ctx, "Bookkeeper")'),
    `${sendFile} must require the BIR Bookkeeper role`
  );
  assert.ok(
    !send.includes("issueBirNumber(tx,"),
    `${sendFile} must not allocate the number itself — the finalize trigger does that`
  );

  const voidRoute = source("app/api/v1/invoices/[id]/void/route.ts");
  const voidFile = "app/api/v1/invoices/[id]/void/route.ts";
  assert.ok(
    voidRoute.includes("setBirActor(tx, actorFromRequest(request, ctx.userId))"),
    `${voidFile} must set the session actor`
  );
  assert.ok(voidRoute.includes("voidBirNumber(tx,"), `${voidFile} must void the register row`);
  assert.ok(
    voidRoute.includes("assertBirVoidAllowed(ctx,"),
    `${voidFile} must enforce the role and reason rules`
  );
});
