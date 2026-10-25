/**
 * Tax-inclusive pricing: "₱2,500 a night, VAT included".
 *
 * A hostel quotes the price the guest pays. The invoice total must therefore BE
 * that price, with 12% VAT carved out of it — not added on top. Get this wrong
 * and the business either overcharges every guest by 12% or files a VAT return
 * built on amounts nobody was ever billed.
 *
 * Two things are proven:
 *
 * 1. The arithmetic. ₱2,500.00 gross at 12% is ₱2,232.14 net + ₱267.86 VAT, and
 *    `net + tax === gross` for every amount and rate — the invariant that keeps
 *    a rounded centavo from becoming an unbalanced journal entry. Net is the
 *    residual (gross - tax), never an independently rounded figure, so there is
 *    no remainder to redistribute in the first place.
 *
 * 2. The posting. Feeding those figures through the real invoice journal entry
 *    (`createInvoiceJournalEntry`, the function the invoice routes call) debits
 *    AR 250,000 and credits revenue 223,214 + output VAT 26,786. Debits equal
 *    credits, so the GL is balanced by construction rather than by luck.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { seedOrgWithContact, setupTestDb, teardownTestDb } from "../helpers/db";
import {
  appDb,
  calcTaxInclusive,
  closeAppDb,
  computeLineAmounts,
  createInvoiceJournalEntry,
  ensureTaxRatesSeeded,
  seedDefaultAccounts,
  splitGrossTax,
} from "../helpers/app-db";

let pool: Pool;

before(async () => {
  pool = await setupTestDb();
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

/** ₱2,500.00 expressed in centavos. */
const GROSS = 250_000;
/** 12% VAT, in basis points. */
const VAT_12 = 1_200;

test("₱2,500 at 12% inclusive splits into ₱2,232.14 net + ₱267.86 VAT", () => {
  const { net, tax } = calcTaxInclusive(GROSS, VAT_12);

  assert.equal(net, 223_214, "net revenue is 223,214 centavos (₱2,232.14)");
  assert.equal(tax, 26_786, "VAT is 26,786 centavos (₱267.86)");
  assert.equal(net + tax, GROSS, "net + tax must equal the price the guest pays");
});

test("the inclusive split never leaves a stray centavo", () => {
  // Every rate a PH org can be seeded with, plus an awkward one, across prices
  // that are deliberately not multiples of anything.
  for (const rate of [1, 300, 1_200, 2_000, 4_999, 10_000]) {
    for (let gross = 0; gross <= 500_000; gross += 137) {
      const { net, tax } = calcTaxInclusive(gross, rate);

      assert.equal(net + tax, gross, `net+tax drifted at gross=${gross} rate=${rate}`);
      assert.ok(net >= 0 && tax >= 0, `negative split at gross=${gross} rate=${rate}`);
      assert.ok(tax <= gross, `tax exceeds gross at gross=${gross} rate=${rate}`);
    }
  }

  // A zero rate is not a special case to crash on: it is a no-tax line.
  assert.deepEqual(calcTaxInclusive(GROSS, 0), { net: GROSS, tax: 0 });
});

test("inclusive and exclusive pricing are different, and the flag decides", () => {
  // The whole point of storing isTaxInclusive is that these two produce
  // different documents from the same typed number.
  const exclusive = computeLineAmounts(GROSS, VAT_12, false);
  assert.equal(exclusive.amount, GROSS, "exclusive: the typed price IS the net");
  assert.equal(exclusive.taxAmount, 30_000, "exclusive: 12% is added on top");

  const inclusive = computeLineAmounts(GROSS, VAT_12, true);
  assert.equal(inclusive.amount, 223_214);
  assert.equal(inclusive.taxAmount, 26_786);
  assert.equal(
    inclusive.amount + inclusive.taxAmount,
    GROSS,
    "inclusive: the typed price is the total"
  );

  // A line with no tax rate is untouched either way.
  assert.deepEqual(computeLineAmounts(GROSS, 0, true), { amount: GROSS, taxAmount: 0 });
});

test("the document split agrees with the ledger's own gross splitter", () => {
  // lib/api/tax-calculator.ts and lib/api/journal-automation.ts each own a copy
  // of this formula — one for pricing documents, one for purchase posting. Two
  // copies are a drift risk, so pin them together: if either is changed alone,
  // this fails.
  for (const rate of [0, 300, 1_200, 2_000, 4_999]) {
    for (let gross = 0; gross <= 500_000; gross += 999) {
      const { net: docNet, tax: docTax } = calcTaxInclusive(gross, rate);
      const { net: ledgerNet, tax: ledgerTax } = splitGrossTax(gross, rate, 10_000);

      assert.equal(docTax, ledgerTax, `tax disagreed at gross=${gross} rate=${rate}`);
      assert.equal(docNet, ledgerNet, `net disagreed at gross=${gross} rate=${rate}`);
    }
  }
});

test("a tax-inclusive invoice posts a balanced journal entry", async () => {
  const { organizationId, contactId } = await seedOrgWithContact(pool, "tax-inclusive");

  // Seed the org exactly as the create route would for a PH business: PHP base
  // currency and the PH chart (which supplies AR 1200, output VAT 2200 and the
  // hostel revenue accounts journal automation addresses by literal code).
  await pool.query(
    `UPDATE "organization" SET "country_code" = 'PH', "default_currency" = 'PHP' WHERE "id" = $1`,
    [organizationId]
  );
  await seedDefaultAccounts(organizationId, "PHP", "PH");
  const seededRates = await ensureTaxRatesSeeded(organizationId, "PH");
  assert.ok(seededRates, "a PH org must resolve the PH tax profile");

  const rates = await appDb.query.taxRate.findMany({
    where: (t, { eq }) => eq(t.organizationId, organizationId),
    columns: { id: true, rate: true, name: true },
  });
  const vat = rates.find((r) => r.rate === VAT_12);
  assert.ok(vat, "the 12% VAT rate must exist");

  const accounts = await appDb.query.chartAccount.findMany({
    where: (a, { eq }) => eq(a.organizationId, organizationId),
    columns: { id: true, code: true },
  });
  const accountByCode = new Map(accounts.map((a) => [a.code, a.id]));
  const revenueAccountId = accountByCode.get("4000");
  assert.ok(revenueAccountId, "the PH chart must provide revenue account 4000");

  // The figures the invoice route derives from the typed gross.
  const { amount: net, taxAmount: tax } = computeLineAmounts(GROSS, VAT_12, true);
  assert.equal(net, 223_214);
  assert.equal(tax, 26_786);

  const invoice = await pool.query<{ id: string }>(
    `INSERT INTO "invoice"
       ("organization_id", "contact_id", "invoice_number", "issue_date", "due_date",
        "subtotal", "tax_total", "total", "is_tax_inclusive")
     VALUES ($1, $2, $3, DATE '2026-03-01', DATE '2026-03-31', $4, $5, $6, true)
     RETURNING "id"`,
    [organizationId, contactId, "SI-TAX-INCL-1", net, tax, GROSS]
  );
  const invoiceId = invoice.rows[0].id;

  await pool.query(
    `INSERT INTO "invoice_line"
       ("invoice_id", "description", "quantity", "unit_price", "account_id",
        "tax_rate_id", "tax_amount", "amount", "sort_order")
     VALUES ($1, $2, 100, $3, $4, $5, $6, $7, 0)`,
    [invoiceId, "Deluxe room, 1 night", GROSS, revenueAccountId, vat.id, tax, net]
  );

  const stored = await appDb.query.invoice.findFirst({
    where: (i, { eq }) => eq(i.id, invoiceId),
    columns: { subtotal: true, taxTotal: true, total: true, isTaxInclusive: true },
  });
  assert.deepEqual(stored, {
    subtotal: 223_214,
    taxTotal: 26_786,
    total: 250_000,
    isTaxInclusive: true,
  });

  const user = await pool.query<{ id: string }>(
    `INSERT INTO "users" ("email") VALUES ($1) RETURNING "id"`,
    [`tax-inclusive-${process.pid}-${Date.now()}@example.test`]
  );
  const userId = user.rows[0].id;

  const entry = await createInvoiceJournalEntry(
    { organizationId, userId },
    {
      invoiceNumber: "SI-TAX-INCL-1",
      total: GROSS,
      taxTotal: tax,
      subtotal: net,
      lines: [{ accountId: revenueAccountId, amount: net, taxAmount: tax }],
      date: "2026-03-01",
      currencyCode: "PHP",
    }
  );
  assert.ok(entry, "posting must return a journal entry");

  const lines = await pool.query<{
    code: string;
    debit_amount: number;
    credit_amount: number;
  }>(
    `SELECT ca."code", jl."debit_amount", jl."credit_amount"
       FROM "journal_line" jl
       JOIN "chart_account" ca ON ca."id" = jl."account_id"
      WHERE jl."journal_entry_id" = $1`,
    [entry.id]
  );

  const byCode = new Map(lines.rows.map((l) => [l.code, l]));
  const ar = byCode.get("1200");
  const revenue = byCode.get("4000");
  const outputVat = byCode.get("2200");

  assert.ok(ar, "the entry must debit accounts receivable");
  assert.equal(Number(ar.debit_amount), GROSS, "AR is the gross the guest owes");
  assert.equal(Number(ar.credit_amount), 0);

  assert.ok(revenue, "the entry must credit revenue");
  assert.equal(Number(revenue.credit_amount), 223_214, "revenue is net of VAT");
  assert.equal(Number(revenue.debit_amount), 0);

  assert.ok(outputVat, "the entry must credit output VAT");
  assert.equal(Number(outputVat.credit_amount), 26_786, "VAT is the tax carved out");
  assert.equal(Number(outputVat.debit_amount), 0);

  const debits = lines.rows.reduce((s, l) => s + Number(l.debit_amount), 0);
  const credits = lines.rows.reduce((s, l) => s + Number(l.credit_amount), 0);
  assert.equal(debits, credits, "the journal entry must balance to zero");
  assert.equal(debits, GROSS, "and it must balance at the amount the guest pays");
});
