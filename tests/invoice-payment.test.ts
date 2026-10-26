/**
 * Invoice payment posting.
 *
 * `recordInvoicePayment` is the single path money received takes into the
 * books — the manual "record payment" form, the Stripe webhook, and (next) the
 * PayMongo/Xendit webhooks all call it. The failure it exists to prevent is a
 * payment that exists while the ledger does not know about it: the invoice
 * reads paid, the receivable stays on the balance sheet, and nothing looks
 * wrong until someone reconciles the trial balance.
 *
 * These run against a real Postgres because that is where the guarantee lives:
 * a row lock on the invoice, one transaction covering payment + allocation +
 * journal entry + invoice balance, and a rollback when the chart of accounts
 * cannot take the entry.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import {
  seedOrgWithContact,
  setupTestDb,
  teardownTestDb,
  type SeededOrg,
} from "./helpers/db";
import {
  InvoicePaymentError,
  closeAppDb,
  recordInvoicePayment,
} from "./helpers/app-db";

let pool: Pool;
let org: SeededOrg;

/** 11,200.00 PHP — a VATable sale, in cents. */
const TOTAL = 1_120_000;
const PAYMENT_DATE = "2026-10-20";

before(async () => {
  pool = await setupTestDb();
  org = await seedOrgWithContact(pool, "invoice-payment");

  // A Philippine org: the invoice and the ledger share one currency, so no
  // exchange rate is needed to settle it.
  await pool.query(
    `UPDATE "organization" SET "default_currency" = 'PHP' WHERE "id" = $1`,
    [org.organizationId]
  );
  await seedChart(org.organizationId);
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

async function seedChart(
  organizationId: string,
  { receivable = true } = {}
): Promise<void> {
  const accounts = [
    { code: "1100", name: "Cash in Bank", type: "asset", subType: "current" },
    ...(receivable
      ? [{ code: "1200", name: "Accounts Receivable", type: "asset", subType: "current" }]
      : []),
    { code: "4000", name: "Sales Revenue", type: "revenue", subType: "operating" },
  ];

  for (const account of accounts) {
    await pool.query(
      `INSERT INTO "chart_account" ("organization_id", "code", "name", "type", "sub_type")
       VALUES ($1, $2, $3, $4, $5)`,
      [organizationId, account.code, account.name, account.type, account.subType]
    );
  }
}

async function makeInvoice(
  organizationId: string,
  contactId: string,
  total = TOTAL
): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO "invoice"
       ("organization_id", "contact_id", "invoice_number", "issue_date", "due_date",
        "status", "total", "amount_paid", "amount_due", "currency_code")
     VALUES ($1, $2, $3, DATE '2026-10-01', DATE '2026-10-31', 'sent', $4, 0, $4, 'PHP')
     RETURNING "id"`,
    [organizationId, contactId, `INV-PAY-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, total]
  );

  return result.rows[0].id;
}

async function countPayments(organizationId: string): Promise<number> {
  const result = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM "payment" WHERE "organization_id" = $1`,
    [organizationId]
  );
  return Number(result.rows[0].count);
}

test("records the payment, posts a balanced entry, and settles the invoice", async () => {
  const invoiceId = await makeInvoice(org.organizationId, org.contactId);

  const result = await recordInvoicePayment({
    organizationId: org.organizationId,
    invoiceId,
    amount: TOTAL,
    date: PAYMENT_DATE,
    method: "card",
    reference: "PayMongo: pay_test_123",
  });

  assert.ok(result.journalEntryId, "a journal entry id must come back");
  assert.equal(result.payment.amount, TOTAL);
  assert.equal(result.payment.currencyCode, "PHP", "payment carries the invoice currency");
  assert.equal(result.payment.journalEntryId, result.journalEntryId);

  assert.equal(result.invoice.status, "paid");
  assert.equal(result.invoice.amountPaid, TOTAL);
  assert.equal(result.invoice.amountDue, 0);
  assert.ok(result.invoice.paidAt, "paidAt is stamped when the invoice clears");

  const lines = await pool.query<{ debit: string; credit: string }>(
    `SELECT "debit_amount"::text AS debit, "credit_amount"::text AS credit
       FROM "journal_line" WHERE "journal_entry_id" = $1`,
    [result.journalEntryId]
  );
  assert.equal(lines.rowCount, 2, "cash and receivable — one entry, two lines");

  const debit = lines.rows.reduce((sum, row) => sum + Number(row.debit), 0);
  const credit = lines.rows.reduce((sum, row) => sum + Number(row.credit), 0);
  assert.equal(debit, TOTAL);
  assert.equal(credit, TOTAL);
  assert.equal(debit, credit, "the entry balances");
});

test("refuses an overpayment and writes nothing", async () => {
  const invoiceId = await makeInvoice(org.organizationId, org.contactId);
  const before = await countPayments(org.organizationId);

  await assert.rejects(
    recordInvoicePayment({
      organizationId: org.organizationId,
      invoiceId,
      amount: TOTAL + 1,
      date: PAYMENT_DATE,
    }),
    (err: unknown) => {
      assert.ok(err instanceof InvoicePaymentError);
      assert.match(err.message, /more than the amount still due/i);
      return true;
    }
  );

  assert.equal(await countPayments(org.organizationId), before, "no payment row");
  const invoice = await pool.query<{ status: string; amount_due: string }>(
    `SELECT "status", "amount_due"::text AS amount_due FROM "invoice" WHERE "id" = $1`,
    [invoiceId]
  );
  assert.equal(invoice.rows[0].status, "sent");
  assert.equal(Number(invoice.rows[0].amount_due), TOTAL);
});

test("refuses a second payment once the invoice is paid in full", async () => {
  const invoiceId = await makeInvoice(org.organizationId, org.contactId);

  await recordInvoicePayment({
    organizationId: org.organizationId,
    invoiceId,
    amount: TOTAL,
    date: PAYMENT_DATE,
  });
  const afterFirst = await countPayments(org.organizationId);

  await assert.rejects(
    recordInvoicePayment({
      organizationId: org.organizationId,
      invoiceId,
      amount: 100,
      date: PAYMENT_DATE,
    }),
    (err: unknown) => {
      assert.ok(err instanceof InvoicePaymentError);
      assert.match(err.message, /already paid/i);
      return true;
    }
  );

  assert.equal(await countPayments(org.organizationId), afterFirst, "no extra payment");
});

test("rolls back when the chart has no receivable account to post against", async () => {
  const incomplete = await seedOrgWithContact(pool, "invoice-payment-noar");
  await pool.query(
    `UPDATE "organization" SET "default_currency" = 'PHP' WHERE "id" = $1`,
    [incomplete.organizationId]
  );
  await seedChart(incomplete.organizationId, { receivable: false });
  const invoiceId = await makeInvoice(incomplete.organizationId, incomplete.contactId);

  await assert.rejects(
    recordInvoicePayment({
      organizationId: incomplete.organizationId,
      invoiceId,
      amount: TOTAL,
      date: PAYMENT_DATE,
    }),
    (err: unknown) => {
      assert.ok(err instanceof InvoicePaymentError);
      assert.match(err.message, /chart of accounts is missing/i);
      return true;
    }
  );

  // The whole transaction rolled back: no payment, no allocation, no entry,
  // and the invoice is still payable rather than quietly marked paid.
  assert.equal(await countPayments(incomplete.organizationId), 0);
  const invoice = await pool.query<{ status: string }>(
    `SELECT "status" FROM "invoice" WHERE "id" = $1`,
    [invoiceId]
  );
  assert.equal(invoice.rows[0].status, "sent");

  const entries = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM "journal_entry" WHERE "organization_id" = $1`,
    [incomplete.organizationId]
  );
  assert.equal(Number(entries.rows[0].count), 0);
});
