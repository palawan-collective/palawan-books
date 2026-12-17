import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

/**
 * Read-only ledger and document queries for SUSI outcomes.
 * Conventions: every query is org-scoped; ledger reads use posted, non-deleted
 * journal entries; money is in integer cents (PHP minor units).
 */

async function rows<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  const res = await db.execute(query);
  return (res.rows ?? []) as unknown as T[];
}

export interface OrgInfo {
  id: string;
  name: string;
  slug: string;
  currency: string;
  countryCode: string | null;
  vatRegistered: boolean;
}

export async function getOrg(orgId: string): Promise<OrgInfo | null> {
  const list = await rows<{
    id: string;
    name: string;
    slug: string;
    currency: string;
    country_code: string | null;
    vat_registered: boolean | null;
  }>(sql`
    select id, name, slug, default_currency as currency, country_code, vat_registered
    from organization where id = ${orgId} limit 1
  `);
  const r = list[0];
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    currency: r.currency || "PHP",
    countryCode: r.country_code,
    vatRegistered: Boolean(r.vat_registered),
  };
}

export async function getUserName(userId: string): Promise<string | null> {
  const list = await rows<{ name: string | null }>(sql`select name from users where id = ${userId} limit 1`);
  return list[0]?.name ?? null;
}

// ---------------------------------------------------------------------------
// Ledger
// ---------------------------------------------------------------------------

export interface AccountAmount {
  code: string;
  name: string;
  amount: number;
}

/** Revenue accounts (credit − debit) for an inclusive date window. */
export async function getRevenueByAccount(orgId: string, from: string, to: string): Promise<AccountAmount[]> {
  const list = await rows<{ code: string; name: string; amount: number }>(sql`
    select a.code, a.name, coalesce(sum(jl.credit_amount - jl.debit_amount), 0)::float8 as amount
    from journal_line jl
    join journal_entry je on je.id = jl.journal_entry_id
    join chart_account a on a.id = jl.account_id
    where je.organization_id = ${orgId}
      and je.status = 'posted'
      and je.deleted_at is null
      and je.date >= ${from}
      and je.date <= ${to}
      and a.type = 'revenue'
    group by a.code, a.name
    order by amount desc
  `);
  return list.map((r) => ({ code: r.code, name: r.name, amount: Number(r.amount) }));
}

export interface LedgerTotals {
  revenue: number;
  cogs: number;
  opex: number;
  netIncome: number;
  grossProfit: number;
}

/** Revenue / COGS / operating expense / net income for an inclusive date window. */
export async function getLedgerTotals(orgId: string, from: string, to: string): Promise<LedgerTotals> {
  const list = await rows<{ type: string; sub_type: string | null; amount: number }>(sql`
    select a.type, a.sub_type,
      coalesce(sum(
        case when a.type = 'revenue'
          then jl.credit_amount - jl.debit_amount
          else jl.debit_amount - jl.credit_amount
        end
      ), 0)::float8 as amount
    from journal_line jl
    join journal_entry je on je.id = jl.journal_entry_id
    join chart_account a on a.id = jl.account_id
    where je.organization_id = ${orgId}
      and je.status = 'posted'
      and je.deleted_at is null
      and je.date >= ${from}
      and je.date <= ${to}
      and a.type in ('revenue', 'expense')
    group by a.type, a.sub_type
  `);

  let revenue = 0;
  let cogs = 0;
  let opex = 0;
  for (const r of list) {
    const amount = Number(r.amount);
    if (r.type === "revenue") revenue += amount;
    else if (r.sub_type === "cogs") cogs += amount;
    else opex += amount;
  }
  const grossProfit = revenue - cogs;
  return { revenue, cogs, opex, grossProfit, netIncome: revenue - cogs - opex };
}

const CASH_CODES = ["1000", "1010", "1100", "1110", "1120", "1130"];

/** Cash, wallet and bank balances as at an inclusive date. */
export async function getCashBalances(orgId: string, asOf: string): Promise<AccountAmount[]> {
  const list = await rows<{ code: string; name: string; balance: number }>(sql`
    select a.code, a.name,
      coalesce(sum(case when je.status = 'posted' and je.deleted_at is null
        then jl.debit_amount - jl.credit_amount else 0 end), 0)::float8 as balance
    from chart_account a
    left join journal_line jl on jl.account_id = a.id
    left join journal_entry je on je.id = jl.journal_entry_id
      and je.organization_id = a.organization_id
      and je.date <= ${asOf}
    where a.organization_id = ${orgId}
      and a.code in ('1000', '1010', '1100', '1110', '1120', '1130')
    group by a.code, a.name
    order by a.code
  `);
  return list.map((r) => ({ code: r.code, name: r.name, amount: Number(r.balance) }));
}

export { CASH_CODES };

// ---------------------------------------------------------------------------
// Sales receipts (daily POS closes)
// ---------------------------------------------------------------------------

export interface ReceiptRow {
  number: string;
  status: string;
  subtotal: number;
  taxTotal: number;
  total: number;
}

export interface DayReceipts {
  count: number;
  subtotal: number;
  taxTotal: number;
  total: number;
  receipts: ReceiptRow[];
}

export async function getSalesReceiptsForDay(orgId: string, date: string): Promise<DayReceipts> {
  const list = await rows<{
    receipt_number: string;
    status: string;
    subtotal: number;
    tax_total: number;
    total: number;
  }>(sql`
    select receipt_number, status, subtotal::float8 as subtotal, tax_total::float8 as tax_total, total::float8 as total
    from sales_receipt
    where organization_id = ${orgId}
      and deleted_at is null
      and date = ${date}
    order by receipt_number
  `);
  const receipts = list.map((r) => ({
    number: r.receipt_number,
    status: r.status,
    subtotal: Number(r.subtotal),
    taxTotal: Number(r.tax_total),
    total: Number(r.total),
  }));
  return {
    count: receipts.length,
    subtotal: receipts.reduce((s, r) => s + r.subtotal, 0),
    taxTotal: receipts.reduce((s, r) => s + r.taxTotal, 0),
    total: receipts.reduce((s, r) => s + r.total, 0),
    receipts,
  };
}

/** Tender accounts (cash/GCash/Maya/bank) debited by that day's sales receipts. */
export async function getTenderMixForDay(orgId: string, date: string): Promise<AccountAmount[]> {
  const list = await rows<{ code: string; name: string; amount: number }>(sql`
    select a.code, a.name, coalesce(sum(jl.debit_amount - jl.credit_amount), 0)::float8 as amount
    from journal_entry je
    join journal_line jl on jl.journal_entry_id = je.id
    join chart_account a on a.id = jl.account_id
    where je.organization_id = ${orgId}
      and je.status = 'posted'
      and je.deleted_at is null
      and je.source_type = 'sales_receipt'
      and je.date = ${date}
      and a.code in ('1000', '1100', '1120', '1130')
    group by a.code, a.name
    order by amount desc
  `);
  return list.map((r) => ({ code: r.code, name: r.name, amount: Number(r.amount) }));
}

// ---------------------------------------------------------------------------
// Invoices / bills
// ---------------------------------------------------------------------------

export interface IssuedInvoiceRow {
  number: string;
  contactName: string;
  total: number;
  status: string;
}

export async function getInvoicesIssuedOn(
  orgId: string,
  date: string
): Promise<{ count: number; total: number; invoices: IssuedInvoiceRow[] }> {
  const list = await rows<{ invoice_number: string; contact_name: string | null; total: number; status: string }>(sql`
    select i.invoice_number, c.name as contact_name, i.total::float8 as total, i.status
    from invoice i
    left join contact c on c.id = i.contact_id
    where i.organization_id = ${orgId}
      and i.deleted_at is null
      and i.issue_date = ${date}
      and i.status not in ('draft', 'void', 'rejected')
    order by i.invoice_number
  `);
  const invoices = list.map((r) => ({
    number: r.invoice_number,
    contactName: r.contact_name ?? "—",
    total: Number(r.total),
    status: r.status,
  }));
  return { count: invoices.length, total: invoices.reduce((s, r) => s + r.total, 0), invoices };
}

export interface OpenDocs {
  count: number;
  due: number;
  overdue: number;
  overdueCount: number;
  dueSoon: number;
  dueSoonCount: number;
}

export async function getReceivablesOpen(orgId: string, today: string): Promise<OpenDocs> {
  const list = await rows<{
    count: number;
    due: number;
    overdue: number;
    overdue_count: number;
    due_soon: number;
    due_soon_count: number;
  }>(sql`
    select
      count(*)::int as count,
      coalesce(sum(amount_due), 0)::float8 as due,
      coalesce(sum(case when due_date < ${today} then amount_due else 0 end), 0)::float8 as overdue,
      (count(*) filter (where due_date < ${today}))::int as overdue_count,
      coalesce(sum(case when due_date >= ${today} and due_date <= (${today}::date + 7) then amount_due else 0 end), 0)::float8 as due_soon,
      (count(*) filter (where due_date >= ${today} and due_date <= (${today}::date + 7)))::int as due_soon_count
    from invoice
    where organization_id = ${orgId}
      and deleted_at is null
      and amount_due > 0
      and status not in ('draft', 'void', 'rejected', 'paid')
  `);
  const r = list[0];
  return {
    count: Number(r?.count ?? 0),
    due: Number(r?.due ?? 0),
    overdue: Number(r?.overdue ?? 0),
    overdueCount: Number(r?.overdue_count ?? 0),
    dueSoon: Number(r?.due_soon ?? 0),
    dueSoonCount: Number(r?.due_soon_count ?? 0),
  };
}

export async function getPayablesOpen(orgId: string, today: string): Promise<OpenDocs> {
  const list = await rows<{
    count: number;
    due: number;
    overdue: number;
    overdue_count: number;
    due_soon: number;
    due_soon_count: number;
  }>(sql`
    select
      count(*)::int as count,
      coalesce(sum(amount_due), 0)::float8 as due,
      coalesce(sum(case when due_date < ${today} then amount_due else 0 end), 0)::float8 as overdue,
      (count(*) filter (where due_date < ${today}))::int as overdue_count,
      coalesce(sum(case when due_date >= ${today} and due_date <= (${today}::date + 7) then amount_due else 0 end), 0)::float8 as due_soon,
      (count(*) filter (where due_date >= ${today} and due_date <= (${today}::date + 7)))::int as due_soon_count
    from bill
    where organization_id = ${orgId}
      and deleted_at is null
      and amount_due > 0
      and status not in ('draft', 'void', 'paid', 'pending_approval')
  `);
  const r = list[0];
  return {
    count: Number(r?.count ?? 0),
    due: Number(r?.due ?? 0),
    overdue: Number(r?.overdue ?? 0),
    overdueCount: Number(r?.overdue_count ?? 0),
    dueSoon: Number(r?.due_soon ?? 0),
    dueSoonCount: Number(r?.due_soon_count ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Payroll (labor accrual)
// ---------------------------------------------------------------------------

export interface PayrollRunInfo {
  id: string;
  start: string;
  end: string;
  status: string;
  totalGross: number;
  totalNet: number;
}

export async function getPayrollRuns(orgId: string): Promise<PayrollRunInfo[]> {
  const list = await rows<{
    id: string;
    pay_period_start: string;
    pay_period_end: string;
    status: string;
    total_gross: number;
    total_net: number;
  }>(sql`
    select id, pay_period_start::text as pay_period_start, pay_period_end::text as pay_period_end,
      status, total_gross::float8 as total_gross, total_net::float8 as total_net
    from payroll_run
    where organization_id = ${orgId} and deleted_at is null and status <> 'void'
    order by pay_period_start
  `);
  return list.map((r) => ({
    id: r.id,
    start: r.pay_period_start,
    end: r.pay_period_end,
    status: r.status,
    totalGross: Number(r.total_gross),
    totalNet: Number(r.total_net),
  }));
}

/** Employer statutory share as a fraction of gross wages, from posted payroll entries. */
export async function getEmployerRatio(orgId: string): Promise<number> {
  const list = await rows<{ employer: number; wages: number }>(sql`
    select
      coalesce(sum(case when a.code = '5120' then jl.debit_amount else 0 end), 0)::float8 as employer,
      coalesce(sum(case when a.code = '5100' then jl.debit_amount else 0 end), 0)::float8 as wages
    from journal_entry je
    join journal_line jl on jl.journal_entry_id = je.id
    join chart_account a on a.id = jl.account_id
    where je.organization_id = ${orgId}
      and je.status = 'posted'
      and je.deleted_at is null
      and je.source_type = 'payroll'
      and a.code in ('5100', '5120')
  `);
  const r = list[0];
  const wages = Number(r?.wages ?? 0);
  const employer = Number(r?.employer ?? 0);
  return wages > 0 ? employer / wages : 0;
}

export interface PayrollCost {
  /** Gross wages accrued in the window. */
  gross: number;
  /** Gross wages + employer statutory share. */
  cost: number;
  /** Runs that contributed, with their prorated gross. */
  runs: { run: PayrollRunInfo; days: number; periodDays: number; gross: number; cost: number }[];
}

/** Prorated payroll cost for an inclusive date window. */
export async function getPayrollCostForRange(orgId: string, from: string, to: string): Promise<PayrollCost> {
  const runs = await getPayrollRuns(orgId);
  const ratio = await getEmployerRatio(orgId);
  const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  const contributors: PayrollCost["runs"] = [];
  for (const run of runs) {
    const start = run.start > from ? run.start : from;
    const end = run.end < to ? run.end : to;
    if (toMs(end) < toMs(start)) continue;
    const days = Math.round((toMs(end) - toMs(start)) / 86_400_000) + 1;
    const periodDays = Math.round((toMs(run.end) - toMs(run.start)) / 86_400_000) + 1;
    const gross = Math.round((run.totalGross * days) / periodDays);
    const cost = Math.round(gross * (1 + ratio));
    contributors.push({ run, days, periodDays, gross, cost });
  }
  return {
    gross: contributors.reduce((s, c) => s + c.gross, 0),
    cost: contributors.reduce((s, c) => s + c.cost, 0),
    runs: contributors,
  };
}

// ---------------------------------------------------------------------------
// BIR tax periods
// ---------------------------------------------------------------------------

export interface TaxPeriodInfo {
  name: string;
  startDate: string;
  endDate: string;
  type: string;
  status: string;
}

export async function getOpenTaxPeriods(orgId: string): Promise<TaxPeriodInfo[]> {
  const list = await rows<{ name: string; start_date: string; end_date: string; type: string; status: string }>(sql`
    select name, start_date::text as start_date, end_date::text as end_date, type, status
    from tax_period
    where organization_id = ${orgId} and status <> 'filed'
    order by end_date
    limit 4
  `);
  return list.map((r) => ({
    name: r.name,
    startDate: r.start_date,
    endDate: r.end_date,
    type: r.type,
    status: r.status,
  }));
}

// ---------------------------------------------------------------------------
// Suppliers / bills
// ---------------------------------------------------------------------------

export interface SupplierOpen {
  id: string;
  name: string;
  openBills: number;
  openDue: number;
  overdue: number;
}

export async function getSuppliersWithOpenBills(orgId: string, today: string): Promise<SupplierOpen[]> {
  const list = await rows<{ id: string; name: string; open_bills: number; open_due: number; overdue: number }>(sql`
    select c.id, c.name,
      count(b.id)::int as open_bills,
      coalesce(sum(b.amount_due), 0)::float8 as open_due,
      coalesce(sum(case when b.due_date < ${today} then b.amount_due else 0 end), 0)::float8 as overdue
    from bill b
    join contact c on c.id = b.contact_id
    where b.organization_id = ${orgId}
      and b.deleted_at is null
      and c.deleted_at is null
      and b.amount_due > 0
      and b.status not in ('draft', 'void', 'paid', 'pending_approval')
    group by c.id, c.name
    order by open_due desc
    limit 12
  `);
  return list.map((r) => ({
    id: r.id,
    name: r.name,
    openBills: Number(r.open_bills),
    openDue: Number(r.open_due),
    overdue: Number(r.overdue),
  }));
}

const SUPPLIER_STOPWORDS = new Set([
  "inc",
  "corp",
  "co",
  "the",
  "and",
  "mock",
  "demo",
  "supplier",
  "suppliers",
  "vendor",
  "vendors",
  "company",
  "invoice",
  "invoices",
  "bill",
  "bills",
  "pull",
  "show",
  "list",
  "open",
  "unpaid",
  "outstanding",
  "please",
  "from",
  "for",
  "with",
  "all",
  "this",
  "last",
  "month",
  "me",
  "my",
]);

function tokensOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !SUPPLIER_STOPWORDS.has(t));
}

/** Find a supplier by a loose name fragment ("san vicente beverage"). */
export async function findSupplierByName(orgId: string, query: string): Promise<{ id: string; name: string } | null> {
  const wanted = tokensOf(query);
  if (wanted.length === 0) return null;

  const list = await rows<{ id: string; name: string; open_due: number }>(sql`
    select c.id, c.name,
      coalesce(sum(case when b.amount_due > 0 then b.amount_due else 0 end), 0)::float8 as open_due
    from contact c
    left join bill b on b.contact_id = c.id
      and b.organization_id = c.organization_id
      and b.deleted_at is null
    where c.organization_id = ${orgId}
      and c.deleted_at is null
    group by c.id, c.name
    having count(b.id) > 0
    order by open_due desc, c.name
  `);

  let best: { id: string; name: string; score: number; openDue: number } | null = null;
  for (const c of list) {
    const nameTokens = tokensOf(c.name);
    const nameLower = c.name.toLowerCase();
    let matched = 0;
    for (const t of wanted) {
      if (nameTokens.some((nt) => nt === t || nt.startsWith(t) || t.startsWith(nt) || nameLower.includes(t))) matched++;
    }
    if (matched === 0) continue;
    const score = matched / wanted.length;
    const openDue = Number(c.open_due);
    if (!best || score > best.score + 0.001 || (Math.abs(score - best.score) < 0.001 && openDue > best.openDue)) {
      best = { id: c.id, name: c.name, score, openDue };
    }
  }
  // Require either every token matched or at least two tokens matched.
  if (!best) return null;
  if (best.score < 1 && wanted.length > 1 && best.score < 0.5) return null;
  return { id: best.id, name: best.name };
}

export interface SupplierBillRow {
  number: string;
  issueDate: string;
  dueDate: string;
  status: string;
  total: number;
  amountDue: number;
  reference: string | null;
}

export async function getSupplierInfo(orgId: string, contactId: string): Promise<{ id: string; name: string } | null> {
  const list = await rows<{ id: string; name: string }>(sql`
    select id, name from contact
    where organization_id = ${orgId} and id = ${contactId} and deleted_at is null
    limit 1
  `);
  return list[0] ?? null;
}

export async function getSupplierBills(orgId: string, contactId: string): Promise<SupplierBillRow[]> {
  const list = await rows<{
    bill_number: string;
    issue_date: string;
    due_date: string;
    status: string;
    total: number;
    amount_due: number;
    reference: string | null;
  }>(sql`
    select bill_number, issue_date::text as issue_date, due_date::text as due_date, status,
      total::float8 as total, amount_due::float8 as amount_due, reference
    from bill
    where organization_id = ${orgId}
      and contact_id = ${contactId}
      and deleted_at is null
    order by issue_date desc, bill_number desc
  `);
  return list.map((r) => ({
    number: r.bill_number,
    issueDate: r.issue_date,
    dueDate: r.due_date,
    status: r.status,
    total: Number(r.total),
    amountDue: Number(r.amount_due),
    reference: r.reference,
  }));
}

export async function getSupplierBillsDueSoon(orgId: string, today: string, limit = 4) {
  const list = await rows<{
    bill_number: string;
    contact_name: string;
    due_date: string;
    amount_due: number;
  }>(sql`
    select b.bill_number, c.name as contact_name, b.due_date::text as due_date, b.amount_due::float8 as amount_due
    from bill b
    join contact c on c.id = b.contact_id
    where b.organization_id = ${orgId}
      and b.deleted_at is null
      and b.amount_due > 0
      and b.status not in ('draft', 'void', 'paid', 'pending_approval')
      and b.due_date <= (${today}::date + 7)
    order by b.due_date asc
    limit ${limit}
  `);
  return list.map((r) => ({
    number: r.bill_number,
    contactName: r.contact_name,
    dueDate: r.due_date,
    amountDue: Number(r.amount_due),
  }));
}
