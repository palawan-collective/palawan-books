/**
 * End-to-end checks for the 100% Cafe Moto demo seed.
 *
 * Seeds the demo into the `*_test` database (fixed "today" 2026-10-26 so
 * the window is deterministic: Jan–Oct 2026), then proves the properties a
 * tester relies on:
 *   • the organization is the real Cafe Moto profile on the PH chart, in PHP;
 *   • the books balance — trial balance and every posted entry;
 *   • documents exist in every status the UI filters on;
 *   • BIR effects happened by themselves (gapless register, VOID row, audit
 *     trail) because the seeder posts through production code;
 *   • EWT and VAT-inclusive pricing follow Philippine rules;
 *   • payroll ran (runs, payslips, TRAIN withholding maths);
 *   • inventory never goes negative and the GL ties to item values;
 *   • cash/bank/wallet balances stay positive (a believable business);
 *   • the requested login works, and re-running the seeder duplicates nothing.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import type { Pool } from "pg";
import { setupTestDb, teardownTestDb } from "../helpers/db";
import { buildMonths, closeAppDb, computeDemoPayroll, seedCafeMotoDemo } from "../helpers/app-db";
import type { CafeMotoSeedResult } from "../../lib/db/demo/cafe-moto";

let pool: Pool;
let result: CafeMotoSeedResult;
let orgId: string;

const ANCHOR = "2026-10-26";

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}
async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return (await rows<T>(sql, params))[0];
}
const num = (v: unknown) => Number(v);

before(async () => {
  pool = await setupTestDb();
  result = await seedCafeMotoDemo({ anchorDate: ANCHOR, log: () => {} });
  orgId = result.organizationId;
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

test("demo window is the trailing ten months ending at the anchor", () => {
  const months = buildMonths(ANCHOR);
  assert.equal(months.length, 10);
  assert.equal(months[0].key, "2026-01");
  assert.equal(months[9].key, "2026-10");
});

test("organization carries the Cafe Moto identity on the Philippine setup", async () => {
  assert.equal(result.alreadySeeded, false);
  const org = await one(
    `select name, slug, default_currency, country_code, address_barangay, address_city,
            tin, branch_code, rdo_code, tax_type, vat_registered, bir_enabled, is_bir_verified, ui_mode
       from organization where id = $1`,
    [orgId]
  );
  assert.equal(org.name, "100% Cafe Moto Hostel Bar & Restaurant");
  assert.equal(org.slug, "100-cafe-moto");
  assert.equal(org.default_currency, "PHP");
  assert.equal(org.country_code, "PH");
  assert.equal(org.address_barangay, "Tiniguiban");
  assert.equal(org.address_city, "Puerto Princesa");
  assert.equal(org.rdo_code, "075");
  assert.equal(org.tax_type, "VAT");
  assert.equal(org.is_bir_verified, true);
  assert.equal(org.ui_mode, "Pro");

  const codes = (await rows<{ code: string }>(
    "select code from chart_account where organization_id = $1",
    [orgId]
  )).map((r) => r.code);
  for (const required of ["1100", "1120", "1200", "1260", "1300", "1500", "2100", "2200", "2215", "2235", "2240", "2400", "2410", "4000", "4020", "4030", "5000", "5100", "5600"]) {
    assert.ok(codes.includes(required), `PH chart contains ${required}`);
  }

  const rates = await rows<{ name: string; rate: number }>(
    "select name, rate from tax_rate where organization_id = $1 order by name",
    [orgId]
  );
  assert.ok(rates.some((r) => r.rate === 1200), "12% VAT rate seeded");
  assert.ok(!rates.some((r) => r.rate === 2000), "no stray 20% rate");
});

test("catalogs landed: menu, beds, services, stock, people", async () => {
  const counts = result.counts;
  assert.ok(counts.sellableItems >= 80, `sellable items (${counts.sellableItems})`);
  assert.ok(counts.stockItems >= 45);
  assert.ok(counts.contacts >= 30);
  assert.ok(counts.employees >= 20);
  const menu = await one<{ n: number }>(
    `select count(*)::int n from inventory_item
      where organization_id = $1 and code ~ '^(APP|BAR|BF|BM|BURG|COF|DES|DRK|JUI|MAIN|PASTA|PIZZA)-'`,
    [orgId]
  );
  assert.ok(num(menu.n) >= 40, `menu items exist (${num(menu.n)})`);
  const beds = await one<{ n: number }>(
    "select count(*)::int n from inventory_item where organization_id = $1 and code like 'BED-%'",
    [orgId]
  );
  assert.equal(num(beds.n), 6);
});

test("the books balance — trial balance and every posted entry", async () => {
  const tb = await one<{ d: string; c: string }>(
    `select coalesce(sum(l.debit_amount),0) d, coalesce(sum(l.credit_amount),0) c
       from journal_line l join journal_entry e on e.id = l.journal_entry_id
      where e.organization_id = $1 and e.status = 'posted'`,
    [orgId]
  );
  assert.equal(num(tb.d), num(tb.c));
  assert.ok(num(tb.d) > 0);

  const unbalanced = await one<{ n: number }>(
    `select count(*)::int n from (
       select e.id from journal_entry e join journal_line l on l.journal_entry_id = e.id
        where e.organization_id = $1 and e.status <> 'draft'
        group by e.id having sum(l.debit_amount) <> sum(l.credit_amount)
     ) x`,
    [orgId]
  );
  assert.equal(num(unbalanced.n), 0);
  assert.ok(result.counts.journalEntries >= 550, "several hundred journal entries");
});

test("documents exist across the statuses the screens filter on", async () => {
  const inv = new Set(
    (await rows<{ status: string }>("select distinct status from invoice where organization_id = $1", [orgId])).map((r) => r.status)
  );
  for (const s of ["draft", "sent", "paid", "overdue", "void", "pending_approval", "rejected"]) {
    assert.ok(inv.has(s), `invoice status ${s}`);
  }
  const bills = new Set(
    (await rows<{ status: string }>("select distinct status from bill where organization_id = $1", [orgId])).map((r) => r.status)
  );
  for (const s of ["draft", "pending_approval", "received", "partial", "paid", "overdue"]) {
    assert.ok(bills.has(s), `bill status ${s}`);
  }
  const quotes = new Set(
    (await rows<{ status: string }>("select distinct status from quote where organization_id = $1", [orgId])).map((r) => r.status)
  );
  for (const s of ["draft", "sent", "accepted", "declined", "expired", "converted"]) {
    assert.ok(quotes.has(s), `quote status ${s}`);
  }
});

test("BIR numbering/register/audit effects happened through production triggers", async () => {
  const reg = await rows<{ action: string; n: number }>(
    "select action, count(*)::int n from bir_document_register where organization_id = $1 group by action",
    [orgId]
  );
  const issued = num(reg.find((r) => r.action === "ISSUED")?.n ?? 0);
  const voids = num(reg.find((r) => r.action === "VOID")?.n ?? 0);
  assert.ok(issued >= 60, `issued register rows (${issued})`);
  assert.equal(voids, 1);
  const seq = await one<{ current_value: number }>(
    "select current_value from bir_invoice_sequence where organization_id = $1",
    [orgId]
  );
  assert.equal(num(seq.current_value), issued);
  const audit = await one<{ n: number }>(
    "select count(*)::int n from bir_audit_log where organization_id = $1",
    [orgId]
  );
  assert.ok(num(audit.n) > 500, "BIR audit trail captured the history");
});

test("VAT-inclusive pricing and EWT follow Philippine rules", async () => {
  // One room line: ₱650 gross at 12% → net ₱580.36, VAT ₱69.64.
  const line = await one<{ amount: number; tax_amount: number; unit_price: number; quantity: number }>(
    `select l.amount, l.tax_amount, l.unit_price, l.quantity
       from invoice_line l join invoice i on i.id = l.invoice_id
      where i.organization_id = $1 and i.is_tax_inclusive and l.unit_price = 65000 and l.quantity >= 100
      limit 1`,
    [orgId]
  );
  const gross = (line.unit_price * line.quantity) / 100;
  assert.equal(line.amount + line.tax_amount, gross, "net + VAT = the price on the menu");
  assert.ok(Math.abs(line.tax_amount - Math.round((gross * 1200) / 11200)) <= 2, "VAT backed out of the gross");

  const ewt = await one<{ total: number; subtotal: number; ewt_amount: number; amount_due: number; amount_paid: number }>(
    "select total, subtotal, ewt_amount, amount_due, amount_paid from invoice where organization_id = $1 and is_ewt_withheld",
    [orgId]
  );
  assert.equal(ewt.ewt_amount, Math.round((ewt.subtotal * 200) / 10000), "EWT is 2% of the NET amount");
  assert.equal(ewt.amount_due + ewt.amount_paid, ewt.total - ewt.ewt_amount, "customer pays total minus EWT");

  const cwt = await one<{ bal: string }>(
    `select coalesce(sum(l.debit_amount - l.credit_amount),0) bal
       from journal_line l join journal_entry e on e.id = l.journal_entry_id
       join chart_account a on a.id = l.account_id
      where e.organization_id = $1 and e.status = 'posted' and a.organization_id = $1 and a.code = '1260'`,
    [orgId]
  );
  assert.equal(num(cwt.bal), ewt.ewt_amount, "withheld tax sits in the CWT receivable asset (1260)");
});

test("foreign-currency and channel scenarios exist", async () => {
  const usd = await one<{ n: number }>(
    "select count(*)::int n from invoice where organization_id = $1 and currency_code = 'USD'",
    [orgId]
  );
  assert.ok(num(usd.n) >= 1);
  const clearing = await one<{ bal: string }>(
    `select coalesce(sum(l.debit_amount - l.credit_amount),0) bal
       from journal_line l join journal_entry e on e.id = l.journal_entry_id
       join chart_account a on a.id = l.account_id
      where e.organization_id = $1 and e.status = 'posted' and a.organization_id = $1 and a.code = '1140'`,
    [orgId]
  );
  assert.ok(num(clearing.bal) >= 0, "OTA clearing never negative");
});

test("inventory is sane and ties to the general ledger", async () => {
  const negItems = await one<{ n: number }>(
    "select count(*)::int n from inventory_item where organization_id = $1 and quantity_on_hand < 0",
    [orgId]
  );
  assert.equal(num(negItems.n), 0);
  const negWh = await one<{ n: number }>(
    "select count(*)::int n from warehouse_stock where organization_id = $1 and quantity < 0",
    [orgId]
  );
  assert.equal(num(negWh.n), 0);
  const tie = await one<{ gl: string; items: string }>(
    `select (select coalesce(sum(l.debit_amount - l.credit_amount),0)
               from journal_line l join journal_entry e on e.id = l.journal_entry_id
               join chart_account a on a.id = l.account_id
              where e.organization_id = $1 and e.status = 'posted' and a.organization_id = $1 and a.code = '1300') gl,
            (select coalesce(sum(total_value),0) from inventory_item where organization_id = $1) items`,
    [orgId]
  );
  assert.equal(num(tie.gl), num(tie.items), "GL 1300 = sum of item book values");
});

test("cash, bank and wallet balances stay believable (never negative)", async () => {
  const balances = await rows<{ code: string; bal: string }>(
    `select a.code, sum(l.debit_amount - l.credit_amount) bal
       from journal_line l join journal_entry e on e.id = l.journal_entry_id
       join chart_account a on a.id = l.account_id
      where e.organization_id = $1 and e.status = 'posted' and a.organization_id = $1
        and a.code in ('1000','1010','1100','1110','1120','1130')
      group by a.code`,
    [orgId]
  );
  for (const b of balances) {
    assert.ok(num(b.bal) >= 0, `${b.code} balance ${b.bal} must not be negative`);
  }
  assert.ok(num(balances.find((b) => b.code === "1100")?.bal ?? 0) > 0, "bank account in funds");
});

test("payroll: runs, payslips and TRAIN withholding maths", async () => {
  const runs = await rows<{ status: string; n: number }>(
    "select status, count(*)::int n from payroll_run where organization_id = $1 group by status",
    [orgId]
  );
  assert.ok(num(runs.find((r) => r.status === "completed")?.n ?? 0) >= 9);
  assert.ok(num(runs.find((r) => r.status === "draft")?.n ?? 0) >= 1, "current run awaiting approval");
  const slips = await one<{ n: number }>(
    `select count(*)::int n from payslip ps join payroll_run r on r.id = ps.payroll_run_id where r.organization_id = $1`,
    [orgId]
  );
  assert.ok(num(slips.n) >= 150);

  // ₱15,000/mo: no income tax (annualised taxable below ₱250k TRAIN threshold).
  const low = computeDemoPayroll(15000_00);
  assert.equal(low.withholding, 0);
  assert.equal(low.mandatoryEe, low.sssEe + low.philEe + low.pagIbigEe);
  // ₱30,000/mo: 15% over ₱250k annualised, spread monthly ≈ ₱1,007.50.
  const mid = computeDemoPayroll(30000_00);
  assert.ok(mid.withholding > 900_00 && mid.withholding < 1100_00, `withholding ${mid.withholding}`);
  // SSS caps at the ₱35,000 salary credit in the mock table.
  const high = computeDemoPayroll(85000_00);
  assert.equal(high.sssEe, Math.round((35000_00 * 500) / 10000));
});

test("the requested owner login actually authenticates (bcrypt)", async () => {
  const owner = await one<{ password_hash: string }>(
    "select password_hash from users where email = $1",
    ["100cafemoto@palawan-books.demo"]
  );
  assert.ok(await bcrypt.compare("150XR!", owner.password_hash));
  assert.equal(await bcrypt.compare("wrong-password", owner.password_hash), false);
  const memberRow = await one<{ role: string }>(
    `select m.role from member m join users u on u.id = m.user_id
      where m.organization_id = $1 and u.email = $2`,
    [orgId, "100cafemoto@palawan-books.demo"]
  );
  assert.equal(memberRow.role, "owner");
});

test("period lock is in place at the end of the first two months", async () => {
  const lock = await one<{ lock_date: string }>(
    "select lock_date::text from period_lock where organization_id = $1",
    [orgId]
  );
  assert.equal(String(lock.lock_date).slice(0, 10), "2026-02-28");
});

test("re-running the seeder duplicates nothing", async () => {
  const before = await one<{ n: number }>(
    "select count(*)::int n from journal_entry where organization_id = $1",
    [orgId]
  );
  const second = await seedCafeMotoDemo({ anchorDate: ANCHOR, log: () => {} });
  assert.equal(second.alreadySeeded, true);
  assert.equal(second.organizationId, orgId);
  const afterCount = await one<{ n: number }>(
    "select count(*)::int n from journal_entry where organization_id = $1",
    [orgId]
  );
  assert.equal(num(afterCount.n), num(before.n));
});
