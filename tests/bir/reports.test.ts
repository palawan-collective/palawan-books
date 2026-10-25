/**
 * The four BIR reports, against a real database.
 *
 * These reports end up in a filing, so the tests assert the numbers a filer
 * would read, not just that a function returned something:
 *
 *   - a draft invoice is not a sale, and a voided one is listed but not counted;
 *   - the VAT on the 2550Q comes from the ledger, while the vatable /
 *     zero-rated / exempt split comes from each line's tax rate kind;
 *   - a trial balance proves debits equal credits, or says it does not.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { seedOrgWithContact, setupTestDb, teardownTestDb } from "../helpers/db";
import {
  appDb,
  closeAppDb,
  ensureTaxRatesSeeded,
  seedDefaultAccounts,
} from "../helpers/app-db";
import {
  BirReportParamError,
  buildBirReport,
} from "../../lib/bir/reports/index";
import { quarterPeriod } from "../../lib/bir/reports/vat-2550q";

let pool: Pool;
let organizationId: string;
let contactId: string;
/** chart account id by code, for the seeded PH chart. */
const account: Record<string, string> = {};
/** tax_rate id by kind, for the seeded PH profile. */
const rate: Record<string, string> = {};

/** Insert an invoice + one line, and return the invoice id. */
async function insertInvoice(opts: {
  number: string;
  date: string;
  status: string;
  net: number;
  tax: number;
  total: number;
  taxRateId: string | null;
}): Promise<string> {
  const inv = await pool.query<{ id: string }>(
    `INSERT INTO "invoice"
       ("organization_id", "contact_id", "invoice_number", "issue_date", "due_date",
        "status", "subtotal", "tax_total", "total", "currency_code")
     VALUES ($1, $2, $3, $4::date, $4::date, $5::"invoice_status", $6, $7, $8, 'PHP')
     RETURNING "id"`,
    [
      organizationId,
      contactId,
      opts.number,
      opts.date,
      opts.status,
      opts.net,
      opts.tax,
      opts.total,
    ]
  );
  const id = inv.rows[0].id;

  await pool.query(
    `INSERT INTO "invoice_line"
       ("invoice_id", "description", "quantity", "unit_price", "account_id",
        "tax_rate_id", "tax_amount", "amount", "sort_order")
     VALUES ($1, $2, 100, $3, $4, $5, $6, $7, 0)`,
    [
      id,
      `${opts.number} line`,
      opts.net + opts.tax,
      account["4000"],
      opts.taxRateId,
      opts.tax,
      opts.net,
    ]
  );

  return id;
}

/** Post a balanced manual entry (debit and credit of the same amount). */
async function postEntry(opts: {
  number: number;
  date: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
}) {
  const entry = await pool.query<{ id: string }>(
    `INSERT INTO "journal_entry"
       ("organization_id", "entry_number", "date", "description", "status")
     VALUES ($1, $2, $3::date, $4, 'posted')
     RETURNING "id"`,
    [organizationId, opts.number, opts.date, opts.description]
  );
  const entryId = entry.rows[0].id;

  await pool.query(
    `INSERT INTO "journal_line"
       ("journal_entry_id", "account_id", "description", "debit_amount", "credit_amount", "currency_code")
     VALUES ($1, $2, 'debit', $3, 0, 'PHP'), ($1, $4, 'credit', 0, $3, 'PHP')`,
    [entryId, account[opts.debitAccount], opts.amount, account[opts.creditAccount]]
  );

  return entryId;
}

before(async () => {
  pool = await setupTestDb();
  const seeded = await seedOrgWithContact(pool, "bir-reports");
  organizationId = seeded.organizationId;
  contactId = seeded.contactId;

  await pool.query(
    `UPDATE "organization" SET "country_code" = 'PH', "default_currency" = 'PHP' WHERE "id" = $1`,
    [organizationId]
  );
  // A name that breaks naive CSV writing, on purpose.
  await pool.query(`UPDATE "contact" SET "name" = $1, "tin" = '987654321', "branch_code" = '00001' WHERE "id" = $2`, [
    'Beach Resort, "Station 2"',
    contactId,
  ]);

  await seedDefaultAccounts(organizationId, "PHP", "PH");
  await ensureTaxRatesSeeded(organizationId, "PH");

  const accounts = await appDb.query.chartAccount.findMany({
    where: (a, { eq }) => eq(a.organizationId, organizationId),
    columns: { id: true, code: true },
  });
  for (const a of accounts) account[a.code] = a.id;
  for (const code of ["1200", "1500", "2100", "2200", "4000"]) {
    assert.ok(account[code], `the PH chart must provide account ${code}`);
  }

  const rates = await appDb.query.taxRate.findMany({
    where: (t, { eq }) => eq(t.organizationId, organizationId),
    columns: { id: true, kind: true, rate: true },
  });
  for (const r of rates) rate[r.kind] = r.id;
  for (const kind of ["standard", "zero_rated", "exempt"]) {
    assert.ok(rate[kind], `the PH profile must provide a ${kind} rate`);
  }

  // Q1 2026 fixture. Inserting an invoice as 'sent' makes the database itself
  // issue the BIR series number (trigger `bir_issue_invoice_number_on_insert`),
  // so the report must read the number from the register, not from
  // invoice.invoiceNumber.
  await insertInvoice({
    number: "SI-STD-1",
    date: "2026-02-10",
    status: "sent",
    net: 100_000,
    tax: 12_000,
    total: 112_000,
    taxRateId: rate.standard,
  });

  await insertInvoice({
    number: "SI-ZR-1",
    date: "2026-02-11",
    status: "sent",
    net: 50_000,
    tax: 0,
    total: 50_000,
    taxRateId: rate.zero_rated,
  });
  await insertInvoice({
    number: "SI-EX-1",
    date: "2026-02-12",
    status: "sent",
    net: 30_000,
    tax: 0,
    total: 30_000,
    taxRateId: rate.exempt,
  });
  // No tax rate at all: must land in "unclassified", never in vatable/exempt.
  await insertInvoice({
    number: "SI-NORATE-1",
    date: "2026-02-13",
    status: "sent",
    net: 5_000,
    tax: 0,
    total: 5_000,
    taxRateId: null,
  });
  // Draft: not a document yet.
  await insertInvoice({
    number: "SI-DRAFT-1",
    date: "2026-02-14",
    status: "draft",
    net: 999_000,
    tax: 119_880,
    total: 1_118_880,
    taxRateId: rate.standard,
  });
  // Void: keeps its place in the book, contributes nothing.
  await insertInvoice({
    number: "SI-VOID-1",
    date: "2026-02-15",
    status: "void",
    net: 40_000,
    tax: 4_800,
    total: 44_800,
    taxRateId: rate.standard,
  });
  // Outside the reporting period.
  await insertInvoice({
    number: "SI-2025-1",
    date: "2025-12-20",
    status: "sent",
    net: 70_000,
    tax: 8_400,
    total: 78_400,
    taxRateId: rate.standard,
  });

  // One bill inside the period, one draft bill that is not a purchase yet.
  await pool.query(
    `INSERT INTO "bill"
       ("organization_id", "contact_id", "bill_number", "supplier_invoice_number",
        "issue_date", "due_date", "status", "subtotal", "tax_total", "total", "currency_code")
     VALUES ($1, $2, 'BILL-1', 'SUP-889', DATE '2026-02-20', DATE '2026-03-20',
             'received', 20000, 2400, 22400, 'PHP'),
            ($1, $2, 'BILL-DRAFT', NULL, DATE '2026-02-21', DATE '2026-03-21',
             'draft', 50000, 6000, 56000, 'PHP')`,
    [organizationId, contactId]
  );

  // Output VAT 12,000 in the ledger (2200 credit) and input VAT 5,000 (1500 debit).
  await postEntry({
    number: 9001,
    date: "2026-02-10",
    description: "Output VAT on SI-STD-1",
    debitAccount: "1200",
    creditAccount: "2200",
    amount: 12_000,
  });
  await postEntry({
    number: 9002,
    date: "2026-02-20",
    description: "Input VAT on SUP-889",
    debitAccount: "1500",
    creditAccount: "2100",
    amount: 5_000,
  });
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

test("sales book lists issued documents, excludes drafts, flags voids", async () => {
  const report = await buildBirReport("sales-book", organizationId, {
    startDate: "2026-01-01",
    endDate: "2026-03-31",
  });
  const data = report.json as {
    rows: { invoiceNumber: string; status: string; birInvoiceNumber: string | null }[];
    totals: { gross: string; vat: string; net: string; invoices: number; voidInvoices: number };
  };

  const numbers = data.rows.map((r) => r.invoiceNumber);
  assert.deepEqual(numbers, [
    "SI-STD-1",
    "SI-ZR-1",
    "SI-EX-1",
    "SI-NORATE-1",
    "SI-VOID-1",
  ]);

  assert.ok(!numbers.includes("SI-DRAFT-1"), "a draft is not a sale");
  assert.ok(!numbers.includes("SI-2025-1"), "a different period is a different book");

  // The voided invoice keeps its row, and is labelled.
  assert.equal(data.rows.at(-1)?.status, "void");

  // Totals: 112,000 + 50,000 + 30,000 + 5,000.
  assert.equal(data.totals.gross, "1970.00");
  assert.equal(data.totals.vat, "120.00");
  assert.equal(data.totals.net, "1850.00");
  assert.equal(data.totals.invoices, 4);
  assert.equal(data.totals.voidInvoices, 1);

  // The BIR series number is carried through from the register.
  assert.equal(data.rows[0].birInvoiceNumber, "INV-2026-000001");
});

test("sales book CSV quotes a customer name that contains a comma and a quote", async () => {
  const report = await buildBirReport("sales-book", organizationId, {
    startDate: "2026-01-01",
    endDate: "2026-03-31",
  });

  assert.ok(
    report.csv.includes('"Beach Resort, ""Station 2"""'),
    "a comma inside a name must not shift every following column"
  );
  assert.ok(report.csv.startsWith("Date,Invoice No.,BIR Invoice No."), "header comes first");
  assert.ok(report.csv.includes("\r\n"), "CRLF line endings for Excel");
});

test("purchase book reproduces the supplier's own invoice number", async () => {
  const report = await buildBirReport("purchase-book", organizationId, {
    startDate: "2026-01-01",
    endDate: "2026-03-31",
  });
  const data = report.json as {
    rows: { billNumber: string; supplierInvoiceNumber: string | null; supplierTin: string | null }[];
    totals: { gross: string; inputVat: string; net: string; bills: number };
  };

  assert.equal(data.rows.length, 1, "the draft bill is not a purchase");
  assert.equal(data.rows[0].supplierInvoiceNumber, "SUP-889");
  assert.equal(data.rows[0].supplierTin, "987-654-321-00001");
  assert.equal(data.totals.gross, "224.00");
  assert.equal(data.totals.inputVat, "24.00");
  assert.equal(data.totals.net, "200.00");
  assert.equal(data.totals.bills, 1);
});

test("2550Q splits sales by rate kind and takes VAT from the ledger", async () => {
  const report = await buildBirReport("2550q", organizationId, { year: 2026, quarter: 1 });
  const data = report.json as {
    sales: Record<string, string>;
    outputVat: { fromLedger: string; fromSalesLines: string; difference: string };
    inputVat: { fromLedger: string };
    netVatPayable: string;
    boxes: { box: string; amount: string | null }[];
  };

  assert.equal(data.sales.vatable, "1000.00");
  assert.equal(data.sales.zeroRated, "500.00");
  assert.equal(data.sales.exempt, "300.00");
  assert.equal(data.sales.unclassified, "50.00");
  assert.equal(data.sales.total, "1850.00");

  assert.equal(data.outputVat.fromLedger, "120.00");
  assert.equal(data.outputVat.fromSalesLines, "120.00");
  assert.equal(data.outputVat.difference, "0.00");
  assert.equal(data.inputVat.fromLedger, "50.00");
  assert.equal(data.netVatPayable, "70.00");

  const box = (code: string) => data.boxes.find((b) => b.box === code)?.amount;
  assert.equal(box("12A"), "1000.00");
  assert.equal(box("12B"), "120.00");
  assert.equal(box("13A"), "500.00");
  assert.equal(box("14A"), "300.00");
  assert.equal(box("15"), "1850.00");
  assert.equal(box("25"), "50.00");
  assert.equal(box("26"), "70.00");
  // Not derivable from the ledger: empty, never a fabricated zero.
  assert.equal(box("17"), null);
  assert.equal(box("27"), null);
});

test("2550Q filename carries the quarter, not a date range", async () => {
  const report = await buildBirReport("2550q", organizationId, { year: 2026, quarter: 1 });

  assert.equal(report.filename, "bir-2550q-2026-Q1.csv");
  assert.equal(report.csv.split("\r\n")[0], "Box,Description,Amount (PHP)");
});

test("trial balance proves debits equal credits", async () => {
  const report = await buildBirReport("trial-balance", organizationId, {
    startDate: "2026-01-01",
    endDate: "2026-03-31",
  });
  const data = report.json as {
    rows: { code: string; debit: string; credit: string; movement: string }[];
    totals: { debit: string; credit: string; difference: string };
    balanced: boolean;
  };

  assert.equal(data.balanced, true);
  assert.equal(data.totals.debit, "170.00");
  assert.equal(data.totals.credit, "170.00");
  assert.equal(data.totals.difference, "0.00");

  const row = (code: string) => data.rows.find((r) => r.code === code);
  assert.equal(row("1200")?.debit, "120.00");
  assert.equal(row("2200")?.credit, "120.00");
  assert.equal(row("1500")?.debit, "50.00");
  assert.equal(row("2100")?.credit, "50.00");
});

test("trial balance CSV ends with the balancing total row", async () => {
  const report = await buildBirReport("trial-balance", organizationId, {
    startDate: "2026-01-01",
    endDate: "2026-03-31",
  });
  const lines = report.csv.trimEnd().split("\r\n");

  assert.ok(lines.at(-1)?.startsWith("TOTAL,"), "the proof travels with the file");
  assert.ok(lines.at(-1)?.includes(",170.00,170.00,0.00,"));
});

test("quarter boundaries follow the calendar, including leap February", () => {
  assert.deepEqual(quarterPeriod(2026, 1), {
    year: 2026,
    quarter: 1,
    startDate: "2026-01-01",
    endDate: "2026-03-31",
  });
  assert.equal(quarterPeriod(2024, 1).endDate, "2024-03-31");
  assert.equal(quarterPeriod(2024, 1).startDate, "2024-01-01");
  assert.equal(quarterPeriod(2026, 4).startDate, "2026-10-01");
  assert.equal(quarterPeriod(2026, 4).endDate, "2026-12-31");
});

test("bad parameters are a 400, not an empty report", async () => {
  await assert.rejects(
    () => buildBirReport("2550q", organizationId, { year: 2026 }),
    (err: unknown) =>
      err instanceof BirReportParamError && /quarter are required/.test(err.message)
  );

  await assert.rejects(
    () =>
      buildBirReport("sales-book", organizationId, {
        startDate: "2026-03-31",
        endDate: "2026-01-01",
      }),
    (err: unknown) =>
      err instanceof BirReportParamError && /is after endDate/.test(err.message)
  );

  await assert.rejects(
    () => buildBirReport("sales-book", organizationId, { startDate: "31/01/2026", endDate: "2026-03-31" }),
    (err: unknown) =>
      err instanceof BirReportParamError && /Invalid date/.test(err.message)
  );

  await assert.rejects(
    () => buildBirReport("2550q", organizationId, { year: 2026, quarter: 5 }),
    (err: unknown) => err instanceof BirReportParamError && /Invalid quarter/.test(err.message)
  );
});
