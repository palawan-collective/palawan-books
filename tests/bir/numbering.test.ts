/**
 * BIR invoice numbering.
 *
 * Proves the three properties the series depends on:
 *   1. Format — INV-{YYYY}-{000001}, laballed with the document's year.
 *   2. No duplicates and no gaps under concurrent finalization.
 *   3. No burnt number when a finalization rolls back.
 *
 * These run through the real modules (issueBirNumber / getNextBirNumber) inside
 * real transactions on the application's own pool, aimed at the test database by
 * tests/helpers/app-db.ts — not a reimplementation of the locking logic.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
  getBirSequenceValue,
  issueBirNumber,
  withActor,
} from "../helpers/app-db";

let pool: Pool;
let org: SeededOrg;

/** Document date used by these tests, so the expected year is fixed. */
const ISSUE_DATE = "2026-01-15";
const YEAR = 2026;

before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool);
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

/** Counter portion of a BIR number: INV-2026-000007 -> 7. */
function counterOf(birNumber: string): number {
  const match = /^INV-(\d{4})-(\d{6})$/.exec(birNumber);
  assert.ok(match, `unexpected BIR number format: ${birNumber}`);
  return Number(match[2]);
}

/** Current counter value for the org, read through a transaction. */
async function sequenceValue(organizationId: string): Promise<number> {
  return appDb.transaction((tx) => getBirSequenceValue(tx, organizationId));
}

async function issueCount(invoiceId: string): Promise<number> {
  const result = await pool.query<{ c: number }>(
    `SELECT count(*)::int AS c FROM "bir_document_register"
      WHERE "invoice_id" = $1 AND "action" = 'ISSUED'`,
    [invoiceId]
  );
  return result.rows[0].c;
}

test("a new organization's first invoice is INV-<year>-000001", async () => {
  // A dedicated organization so this assertion does not depend on what earlier
  // tests in the file have already issued.
  const fresh = await seedOrgWithContact(pool, "bir-seq-fresh");
  const [invoiceId] = await insertInvoices(pool, fresh, 1, "NUM-FIRST");

  const issued = await appDb.transaction((tx) =>
    issueBirNumber(tx, {
      organizationId: fresh.organizationId,
      invoiceId,
      issueDate: ISSUE_DATE,
    })
  );

  assert.equal(issued.alreadyIssued, false);
  assert.equal(issued.number, `INV-${YEAR}-000001`);
  assert.equal(await sequenceValue(fresh.organizationId), 1);
});

test("concurrent finalizations get unique, consecutive numbers", async () => {
  const COUNT = 8;
  const ids = await insertInvoices(pool, org, COUNT, "NUM-CONC");
  assert.equal(ids.length, COUNT);

  const before = await sequenceValue(org.organizationId);

  // Eight transactions race for the same counter row. The SELECT ... FOR UPDATE
  // serializes them; nothing else does.
  const issued = await Promise.all(
    ids.map((invoiceId) =>
      withActor(randomUUID(), "127.0.0.1", "bir-numbering-test", async (tx) =>
        issueBirNumber(tx, {
          organizationId: org.organizationId,
          invoiceId,
          issueDate: ISSUE_DATE,
        })
      )
    )
  );

  const numbers = issued.map((i) => i.number);

  // No duplicates.
  assert.equal(new Set(numbers).size, COUNT, `duplicate numbers: ${numbers.join(", ")}`);

  // No gaps: the counters must be exactly before+1 .. before+COUNT.
  const counters = numbers.map(counterOf).sort((a, b) => a - b);
  assert.deepEqual(
    counters,
    Array.from({ length: COUNT }, (_, i) => before + i + 1),
    `expected a gapless run after ${before}, got ${counters.join(", ")}`
  );

  // Each invoice got exactly one register row.
  for (const invoiceId of ids) {
    assert.equal(await issueCount(invoiceId), 1);
  }

  // And the counter advanced by exactly the number of documents issued.
  assert.equal(await sequenceValue(org.organizationId), before + COUNT);
});

test("a rolled-back finalization does not burn a number", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "NUM-ROLLBACK");

  const before = await sequenceValue(org.organizationId);

  // Issue, then fail. This is the case a PostgreSQL SEQUENCE would get wrong:
  // it would keep the number and leave a hole in the series.
  await assert.rejects(
    appDb.transaction(async (tx) => {
      await issueBirNumber(tx, {
        organizationId: org.organizationId,
        invoiceId,
        issueDate: ISSUE_DATE,
      });
      throw new Error("simulated failure after allocating a number");
    }),
    /simulated failure/
  );

  assert.equal(
    await sequenceValue(org.organizationId),
    before,
    "the counter must roll back with the transaction"
  );
  assert.equal(await issueCount(invoiceId), 0, "no register row may survive the rollback");

  // The number is reissued to the next document rather than skipped.
  const next = await appDb.transaction((tx) =>
    issueBirNumber(tx, {
      organizationId: org.organizationId,
      invoiceId,
      issueDate: ISSUE_DATE,
    })
  );
  assert.equal(counterOf(next.number), before + 1, "the released number is handed out again");
});

test("re-issuing the same invoice returns its existing number", async () => {
  const [invoiceId] = await insertInvoices(pool, org, 1, "NUM-IDEMPOTENT");

  const first = await appDb.transaction((tx) =>
    issueBirNumber(tx, {
      organizationId: org.organizationId,
      invoiceId,
      issueDate: ISSUE_DATE,
    })
  );
  const second = await appDb.transaction((tx) =>
    issueBirNumber(tx, {
      organizationId: org.organizationId,
      invoiceId,
      issueDate: ISSUE_DATE,
    })
  );

  assert.equal(first.alreadyIssued, false);
  assert.equal(second.alreadyIssued, true);
  assert.equal(second.number, first.number, "a retried finalize must not renumber");
  assert.equal(await issueCount(invoiceId), 1, "only one ISSUED row per invoice");

  // And the retry did not consume a counter value.
  const value = await sequenceValue(org.organizationId);
  assert.equal(counterOf(first.number), value);
});
