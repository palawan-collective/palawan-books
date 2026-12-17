/**
 * Shared plumbing for the 100% Cafe Moto demo seeder.
 *
 * The rules that keep the demo honest live here:
 *   • Every journal entry written by `postJournal` must balance to the
 *     centavo, or seeding stops. A demo with an unbalanced trial balance
 *     teaches the client that the software cannot be trusted.
 *   • Invoices/bills post through the SAME helpers the REST routes use
 *     (`createInvoiceJournalEntry`, `createBillJournalEntry`,
 *     `recordInvoicePayment`, `createPaymentJournalEntry`), so the demo
 *     exercises production posting code — including the BIR numbering
 *     triggers that fire when an invoice lands in sent/partial/paid.
 *   • Philippine prices are VAT-INCLUSIVE: line amounts are derived with
 *     `computeLineAmounts(entered, rate, true)` for sales documents.
 */
import { and, eq } from "drizzle-orm";
import { db } from "../index";
import {
  bill,
  billLine,
  chartAccount,
  fiscalYear,
  invoice,
  invoiceLine,
  journalEntry,
  journalLine,
  payment,
  paymentAllocation,
  salesReceipt,
  salesReceiptLine,
} from "../schema";
import {
  createBillJournalEntry,
  createInvoiceJournalEntry,
  createPaymentJournalEntry,
  getNextEntryNumber,
  mapBillLinesForPosting,
  recordBillStockReceipts,
} from "@/lib/api/journal-automation";
import { computeLineAmounts } from "@/lib/api/tax-calculator";
import { recordInvoicePayment } from "@/lib/api/invoice-payment";
import { invoiceTotalsWithEwt } from "@/lib/bir/ewt";

// ---------------------------------------------------------------------------
// Dates — all "YYYY-MM-DD" string arithmetic in UTC, so the seed is the
// same in every timezone. The anchor ("today") is taken in Asia/Manila.
// ---------------------------------------------------------------------------

export interface MonthRef {
  /** 0 = oldest month in the demo window. */
  index: number;
  year: number;
  month: number; // 1-12
  start: string; // YYYY-MM-01
  end: string; // last day
  label: string; // "Jan 2026"
  key: string; // "2026-01"
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function dateStr(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad2(month)}-${pad2(Math.min(day, last))}`;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonthsTo(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

export function monthRef(index: number, year: number, month: number): MonthRef {
  return {
    index,
    year,
    month,
    start: dateStr(year, month, 1),
    end: dateStr(year, month, 31),
    label: `${MONTH_NAMES[month - 1]} ${year}`,
    key: `${year}-${pad2(month)}`,
  };
}

/** The 10 calendar months ending with the anchor month, oldest first. */
export function buildMonths(anchorIso: string, count = 10): MonthRef[] {
  const [y, m] = anchorIso.split("-").map(Number);
  const out: MonthRef[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const { year, month } = addMonthsTo(y, m, -i);
    out.push(monthRef(count - 1 - i, year, month));
  }
  return out;
}

/** Today in Asia/Manila as YYYY-MM-DD (the business is in Palawan). */
export function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

/** Deterministic PRNG (mulberry32) — the demo must not change between runs. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Seeder context
// ---------------------------------------------------------------------------

export interface TaxQuarterTotals {
  vatableSalesNet: number;
  outputVat: number;
  zeroRatedSales: number;
  exemptSales: number;
  purchasesGoodsNet: number;
  purchasesServicesNet: number;
  inputVat: number;
}

export interface DemoItem {
  id: string;
  code: string;
  purchasePrice: number;
  salePrice: number;
}

export interface CafeMotoCtx {
  orgId: string;
  ownerUserId: string;
  anchorDate: string;
  months: MonthRef[];
  openingDate: string;
  log: (msg: string) => void;
  rng: () => number;
  usersByKey: Map<string, string>;
  membersByKey: Map<string, string>;
  accounts: Map<string, string>; // chart code -> id
  taxRateIds: Record<"vat" | "zero" | "exempt" | "noVat", string>;
  taxRateBp: Record<"vat" | "zero" | "exempt" | "noVat", number>;
  contacts: Map<string, string>;
  items: Map<string, DemoItem>; // every inventory item by code
  warehouses: Map<string, string>;
  bankAccounts: Map<string, { id: string; chartCode: string }>;
  costCenters: Map<string, string>;
  fiscalYears: Map<number, string>;
  counts: Record<string, number>;
  taxByQuarter: Map<string, TaxQuarterTotals>;
  /** Running document counters (INV-00001, BILL-00001, …). */
  seq: Record<string, number>;
  apiKeyPlain: string | null;
}

export function bump(ctx: CafeMotoCtx, key: string, by = 1): void {
  ctx.counts[key] = (ctx.counts[key] ?? 0) + by;
}

export function quarterKeyOf(isoDate: string): string {
  const [y, m] = isoDate.split("-").map(Number);
  return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
}

export function taxQuarter(ctx: CafeMotoCtx, isoDate: string): TaxQuarterTotals {
  const key = quarterKeyOf(isoDate);
  let t = ctx.taxByQuarter.get(key);
  if (!t) {
    t = { vatableSalesNet: 0, outputVat: 0, zeroRatedSales: 0, exemptSales: 0, purchasesGoodsNet: 0, purchasesServicesNet: 0, inputVat: 0 };
    ctx.taxByQuarter.set(key, t);
  }
  return t;
}

/** Seasonal + jitter scaling for a monthly target amount. */
export function scale(ctx: CafeMotoCtx, baseCents: number, month: MonthRef, seasonal: Record<number, number>): number {
  const factor = (seasonal[month.month] ?? 1) * (0.94 + ctx.rng() * 0.12);
  return Math.round(baseCents * factor);
}

export function nextDocNumber(ctx: CafeMotoCtx, kind: string, prefix: string): string {
  const n = (ctx.seq[kind] ?? 0) + 1;
  ctx.seq[kind] = n;
  return `${prefix}-${String(n).padStart(5, "0")}`;
}

// ---------------------------------------------------------------------------
// Balanced manual journals
// ---------------------------------------------------------------------------

export interface JournalLeg {
  code?: string;
  accountId?: string;
  debit?: number;
  credit?: number;
  description?: string;
  costCenterCode?: string;
  projectId?: string | null;
}

export async function postJournal(
  ctx: CafeMotoCtx,
  input: {
    date: string;
    description: string;
    sourceType: string;
    sourceId?: string | null;
    reference?: string | null;
    status?: "posted" | "draft" | "void";
    legs: JournalLeg[];
    createdBy?: string;
  }
): Promise<string> {
  const legs = input.legs.filter((l) => (l.debit ?? 0) > 0 || (l.credit ?? 0) > 0);
  const debits = legs.reduce((s, l) => s + (l.debit ?? 0), 0);
  const credits = legs.reduce((s, l) => s + (l.credit ?? 0), 0);
  if (debits !== credits || debits <= 0) {
    throw new Error(
      `Cafe Moto demo: unbalanced journal "${input.description}" on ${input.date}: DR ${debits} ≠ CR ${credits}`
    );
  }
  const entryNumber = await getNextEntryNumber(ctx.orgId);
  const fyId = ctx.fiscalYears.get(Number(input.date.slice(0, 4)));
  const [entry] = await db
    .insert(journalEntry)
    .values({
      organizationId: ctx.orgId,
      entryNumber,
      date: input.date,
      description: input.description,
      reference: input.reference ?? null,
      status: input.status ?? "posted",
      fiscalYearId: fyId ?? null,
      sourceType: input.sourceType,
      sourceId: input.sourceId ?? null,
      createdBy: input.createdBy ?? ctx.ownerUserId,
      postedAt: (input.status ?? "posted") === "posted" ? new Date() : null,
    })
    .returning();
  await db.insert(journalLine).values(
    legs.map((l) => {
      const accountId = l.accountId ?? ctx.accounts.get(l.code ?? "");
      if (!accountId) throw new Error(`Cafe Moto demo: unknown account code ${l.code}`);
      return {
        journalEntryId: entry.id,
        accountId,
        description: l.description ?? input.description,
        debitAmount: l.debit ?? 0,
        creditAmount: l.credit ?? 0,
        currencyCode: "PHP",
        exchangeRate: 1000000,
        costCenterId: l.costCenterCode ? ctx.costCenters.get(l.costCenterCode) ?? null : null,
        projectId: l.projectId ?? null,
      };
    })
  );
  bump(ctx, "journalEntries");
  return entry.id;
}

// ---------------------------------------------------------------------------
// Invoices (production posting path)
// ---------------------------------------------------------------------------

export type DemoTaxKind = "vat" | "zero" | "exempt" | "noVat";

export interface DemoDocLine {
  description: string;
  /** Whole units (stored ×100). */
  quantity: number;
  /** Entered unit price in centavos (VAT-inclusive for sales, net for bills). */
  unitPriceCents: number;
  accountCode: string;
  tax: DemoTaxKind;
  itemCode?: string;
  costCenterCode?: string;
  discountBp?: number;
}

export interface CreatedInvoice {
  id: string;
  number: string;
  total: number;
  amountDue: number;
  contactId: string;
  issueDate: string;
}

export async function createDemoInvoice(
  ctx: CafeMotoCtx,
  input: {
    contactKey: string;
    issueDate: string;
    dueInDays?: number;
    dueDate?: string;
    /** Final state the demo wants the invoice in. */
    target: "draft" | "sent" | "overdue" | "pending_approval" | "rejected";
    lines: DemoDocLine[];
    currencyCode?: string;
    isTaxInclusive?: boolean;
    ewtWithheld?: boolean;
    invoiceType?: "standard" | "deposit" | "retainer";
    depositPercent?: number;
    notes?: string;
    reference?: string;
  }
): Promise<CreatedInvoice> {
  const contactId = ctx.contacts.get(input.contactKey);
  if (!contactId) throw new Error(`Cafe Moto demo: unknown contact ${input.contactKey}`);
  const inclusive = input.isTaxInclusive ?? true;
  const currencyCode = input.currencyCode ?? "PHP";

  const computed = input.lines.map((l) => {
    const gross = Math.round(l.quantity * l.unitPriceCents * (1 - (l.discountBp ?? 0) / 10000));
    const rate = ctx.taxRateBp[l.tax];
    const { amount, taxAmount } = computeLineAmounts(gross, rate, inclusive);
    return { line: l, entered: gross, amount, taxAmount };
  });
  const subtotal = computed.reduce((s, c) => s + c.amount, 0);
  const taxTotal = computed.reduce((s, c) => s + c.taxAmount, 0);
  const totals = invoiceTotalsWithEwt({ subtotal, taxTotal, isEwtWithheld: input.ewtWithheld });

  const posted = input.target === "sent" || input.target === "overdue";
  // Born "sent" so the BIR INSERT trigger allocates a register number,
  // exactly like the app's send path. Draft-family statuses stay unnumbered.
  const insertStatus = posted ? "sent" : input.target;
  const number = nextDocNumber(ctx, "invoice", "INV");
  const dueDate = input.dueDate ?? addDays(input.issueDate, input.dueInDays ?? 15);

  const [row] = await db
    .insert(invoice)
    .values({
      organizationId: ctx.orgId,
      contactId,
      invoiceNumber: number,
      issueDate: input.issueDate,
      dueDate,
      status: insertStatus,
      invoiceType: input.invoiceType ?? "standard",
      depositPercent: input.depositPercent ?? null,
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      subtotal: totals.subtotal,
      taxTotal: totals.taxTotal,
      total: totals.total,
      isTaxInclusive: inclusive,
      isEwtWithheld: !!input.ewtWithheld,
      ewtAmount: totals.ewtAmount,
      amountPaid: 0,
      amountDue: totals.amountDue,
      currencyCode,
      sentAt: posted ? new Date(`${input.issueDate}T09:00:00Z`) : null,
      createdBy: ctx.ownerUserId,
    })
    .returning();

  await db.insert(invoiceLine).values(
    computed.map((c, i) => ({
      invoiceId: row.id,
      description: c.line.description,
      quantity: Math.round(c.line.quantity * 100),
      unitPrice: c.line.unitPriceCents,
      accountId: ctx.accounts.get(c.line.accountCode) ?? null,
      taxRateId: ctx.taxRateIds[c.line.tax],
      discountPercent: c.line.discountBp ?? 0,
      taxAmount: c.taxAmount,
      amount: c.amount,
      costCenterId: c.line.costCenterCode ? ctx.costCenters.get(c.line.costCenterCode) ?? null : null,
      inventoryItemId: c.line.itemCode ? ctx.items.get(c.line.itemCode)?.id ?? null : null,
      sortOrder: i,
    }))
  );
  bump(ctx, "invoices");

  if (posted) {
    const entry = await createInvoiceJournalEntry(
      { organizationId: ctx.orgId, userId: ctx.ownerUserId },
      {
        invoiceNumber: number,
        total: totals.total,
        taxTotal: totals.taxTotal,
        subtotal: totals.subtotal,
        ewtAmount: totals.ewtAmount,
        lines: computed.map((c) => ({
          accountId: ctx.accounts.get(c.line.accountCode) ?? null,
          amount: c.amount,
          taxAmount: c.taxAmount,
        })),
        date: input.issueDate,
        currencyCode,
      }
    );
    if (!entry) throw new Error(`Cafe Moto demo: invoice ${number} did not post to the GL`);
    await db.update(invoice).set({ journalEntryId: entry.id }).where(eq(invoice.id, row.id));
    bump(ctx, "journalEntries");

    // Feed the 2550Q tax-period demo figures (sales side).
    const q = taxQuarter(ctx, input.issueDate);
    for (const c of computed) {
      if (c.line.tax === "vat") q.vatableSalesNet += c.amount;
      else if (c.line.tax === "zero") q.zeroRatedSales += c.amount;
      else if (c.line.tax === "exempt") q.exemptSales += c.amount;
    }
    q.outputVat += totals.taxTotal;
  }

  if (input.target === "overdue") {
    await db
      .update(invoice)
      .set({ status: "overdue", updatedAt: new Date() })
      .where(eq(invoice.id, row.id));
  }

  return { id: row.id, number, total: totals.total, amountDue: totals.amountDue, contactId, issueDate: input.issueDate };
}

/** Pay (fully or partly) an invoice through the production payment path. */
export async function payDemoInvoice(
  ctx: CafeMotoCtx,
  inv: CreatedInvoice,
  opts: { date: string; amountCents?: number; method: "bank_transfer" | "cash" | "card" | "other"; bankKey: string; reference: string }
): Promise<void> {
  const bank = ctx.bankAccounts.get(opts.bankKey);
  await recordInvoicePayment({
    organizationId: ctx.orgId,
    invoiceId: inv.id,
    amount: opts.amountCents ?? inv.amountDue,
    date: opts.date,
    method: opts.method,
    reference: opts.reference,
    bankAccountId: bank?.id ?? null,
    createdBy: ctx.ownerUserId,
  });
  bump(ctx, "paymentsReceived");
  bump(ctx, "journalEntries");
}

// ---------------------------------------------------------------------------
// Sales receipts (POS day summaries) — tenders split across cash/GCash/Maya/bank
// ---------------------------------------------------------------------------

export async function createDemoSalesReceipt(
  ctx: CafeMotoCtx,
  input: {
    date: string;
    contactKey: string;
    lines: DemoDocLine[];
    status?: "paid" | "draft" | "void";
    /** Tender mix as basis points of the total; must sum to 10000. */
    tenders: { bankKey: string; chartCode: string; shareBp: number }[];
    notes?: string;
  }
): Promise<string> {
  const contactId = ctx.contacts.get(input.contactKey);
  if (!contactId) throw new Error(`Cafe Moto demo: unknown contact ${input.contactKey}`);
  const computed = input.lines.map((l) => {
    const gross = Math.round(l.quantity * l.unitPriceCents);
    const { amount, taxAmount } = computeLineAmounts(gross, ctx.taxRateBp[l.tax], true);
    return { line: l, amount, taxAmount };
  });
  const subtotal = computed.reduce((s, c) => s + c.amount, 0);
  const taxTotal = computed.reduce((s, c) => s + c.taxAmount, 0);
  const total = subtotal + taxTotal;
  const number = nextDocNumber(ctx, "sales_receipt", "SR");
  const status = input.status ?? "paid";
  const primaryBank = ctx.bankAccounts.get(input.tenders[0]?.bankKey ?? "bank-current");

  const [row] = await db
    .insert(salesReceipt)
    .values({
      organizationId: ctx.orgId,
      contactId,
      receiptNumber: number,
      date: input.date,
      status,
      notes: input.notes ?? null,
      subtotal,
      taxTotal,
      total,
      currencyCode: "PHP",
      bankAccountId: primaryBank?.id ?? null,
      depositAccountId: primaryBank ? ctx.accounts.get(primaryBank.chartCode) ?? null : null,
      voidedAt: status === "void" ? new Date(`${input.date}T12:00:00Z`) : null,
      createdBy: ctx.ownerUserId,
    })
    .returning();

  await db.insert(salesReceiptLine).values(
    computed.map((c, i) => ({
      salesReceiptId: row.id,
      description: c.line.description,
      quantity: Math.round(c.line.quantity * 100),
      unitPrice: c.line.unitPriceCents,
      accountId: ctx.accounts.get(c.line.accountCode) ?? null,
      taxRateId: ctx.taxRateIds[c.line.tax],
      taxAmount: c.taxAmount,
      amount: c.amount,
      costCenterId: c.line.costCenterCode ? ctx.costCenters.get(c.line.costCenterCode) ?? null : null,
      inventoryItemId: c.line.itemCode ? ctx.items.get(c.line.itemCode)?.id ?? null : null,
      sortOrder: i,
    }))
  );
  bump(ctx, "salesReceipts");

  if (status === "paid") {
    // Tender legs are the residual split of the total, so the entry balances.
    const legs: JournalLeg[] = [];
    let allocated = 0;
    input.tenders.forEach((t, i) => {
      const isLast = i === input.tenders.length - 1;
      const amt = isLast ? total - allocated : Math.round((total * t.shareBp) / 10000);
      allocated += amt;
      if (amt > 0) legs.push({ code: t.chartCode, debit: amt, description: `POS tender — ${input.date}` });
    });
    for (const c of computed) {
      if (c.amount > 0)
        legs.push({ code: c.line.accountCode, credit: c.amount, description: c.line.description, costCenterCode: c.line.costCenterCode });
    }
    if (taxTotal > 0) legs.push({ code: "2200", credit: taxTotal, description: "Output VAT on POS sales" });
    const entryId = await postJournal(ctx, {
      date: input.date,
      description: `Sales receipt ${number} — walk-in POS summary`,
      sourceType: "sales_receipt",
      sourceId: row.id,
      reference: number,
      legs,
    });
    await db.update(salesReceipt).set({ journalEntryId: entryId }).where(eq(salesReceipt.id, row.id));

    const q = taxQuarter(ctx, input.date);
    for (const c of computed) if (c.line.tax === "vat") q.vatableSalesNet += c.amount;
    q.outputVat += taxTotal;
  }
  return row.id;
}

// ---------------------------------------------------------------------------
// Bills (production posting path) + made payments
// ---------------------------------------------------------------------------

export interface CreatedBill {
  id: string;
  number: string;
  total: number;
  contactId: string;
  issueDate: string;
  lineIds: string[];
}

export async function createDemoBill(
  ctx: CafeMotoCtx,
  input: {
    contactKey: string;
    issueDate: string;
    dueInDays?: number;
    dueDate?: string;
    target: "draft" | "pending_approval" | "received" | "overdue";
    supplierInvoiceNumber?: string;
    lines: (DemoDocLine & { warehouseCode?: string; goodsReceiptLineId?: string | null })[];
    notes?: string;
    reference?: string;
    /** "goods" feeds the 2550Q goods line, "services" the services line. */
    purchaseKind?: "goods" | "services";
  }
): Promise<CreatedBill> {
  const contactId = ctx.contacts.get(input.contactKey);
  if (!contactId) throw new Error(`Cafe Moto demo: unknown contact ${input.contactKey}`);
  // Supplier prices are entered NET of VAT in this demo (VAT added on top),
  // which is how the bill form behaves without a tax-inclusive flag.
  const computed = input.lines.map((l) => {
    const net = Math.round(l.quantity * l.unitPriceCents * (1 - (l.discountBp ?? 0) / 10000));
    const { amount, taxAmount } = computeLineAmounts(net, ctx.taxRateBp[l.tax], false);
    return { line: l, amount, taxAmount };
  });
  const subtotal = computed.reduce((s, c) => s + c.amount, 0);
  const taxTotal = computed.reduce((s, c) => s + c.taxAmount, 0);
  const total = subtotal + taxTotal;
  const number = nextDocNumber(ctx, "bill", "BILL");
  const posted = input.target === "received" || input.target === "overdue";

  const [row] = await db
    .insert(bill)
    .values({
      organizationId: ctx.orgId,
      contactId,
      billNumber: number,
      supplierInvoiceNumber: input.supplierInvoiceNumber ?? null,
      issueDate: input.issueDate,
      dueDate: input.dueDate ?? addDays(input.issueDate, input.dueInDays ?? 15),
      status: posted ? "received" : input.target,
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      subtotal,
      taxTotal,
      total,
      amountPaid: 0,
      amountDue: total,
      currencyCode: "PHP",
      receivedAt: posted ? new Date(`${input.issueDate}T10:00:00Z`) : null,
      approvedBy: posted ? ctx.ownerUserId : null,
      approvedAt: posted ? new Date(`${input.issueDate}T10:00:00Z`) : null,
      createdBy: ctx.ownerUserId,
    })
    .returning();

  const insertedLines = await db
    .insert(billLine)
    .values(
      computed.map((c, i) => ({
        billId: row.id,
        description: c.line.description,
        quantity: Math.round(c.line.quantity * 100),
        unitPrice: c.line.unitPriceCents,
        accountId: ctx.accounts.get(c.line.accountCode) ?? null,
        taxRateId: ctx.taxRateIds[c.line.tax],
        discountPercent: c.line.discountBp ?? 0,
        taxAmount: c.taxAmount,
        amount: c.amount,
        costCenterId: c.line.costCenterCode ? ctx.costCenters.get(c.line.costCenterCode) ?? null : null,
        inventoryItemId: c.line.itemCode ? ctx.items.get(c.line.itemCode)?.id ?? null : null,
        warehouseId: c.line.warehouseCode ? ctx.warehouses.get(c.line.warehouseCode) ?? null : null,
        goodsReceiptLineId: c.line.goodsReceiptLineId ?? null,
        sortOrder: i,
      }))
    )
    .returning();
  bump(ctx, "bills");

  if (posted) {
    const mapped = await mapBillLinesForPosting(
      ctx.orgId,
      computed.map((c) => ({
        accountId: ctx.accounts.get(c.line.accountCode) ?? null,
        amount: c.amount,
        taxAmount: c.taxAmount,
        taxRateId: ctx.taxRateIds[c.line.tax],
        inventoryItemId: c.line.itemCode ? ctx.items.get(c.line.itemCode)?.id ?? null : null,
      }))
    );
    const entry = await createBillJournalEntry(
      { organizationId: ctx.orgId, userId: ctx.ownerUserId },
      { billNumber: number, total, taxTotal, lines: mapped, date: input.issueDate, currencyCode: "PHP" }
    );
    if (!entry) throw new Error(`Cafe Moto demo: bill ${number} did not post to the GL`);
    await db.update(bill).set({ journalEntryId: entry.id }).where(eq(bill.id, row.id));
    bump(ctx, "journalEntries");

    // Perpetual stock receipt for lines that buy stock (qty/value, no GL).
    const stockLines = computed.filter((c) => c.line.itemCode);
    if (stockLines.length > 0) {
      await db.transaction(async (tx) => {
        await recordBillStockReceipts(
          { organizationId: ctx.orgId, userId: ctx.ownerUserId },
          stockLines.map((c) => ({
            inventoryItemId: ctx.items.get(c.line.itemCode!)?.id ?? null,
            amount: c.amount,
            quantity: Math.round(c.line.quantity * 100),
            warehouseId: c.line.warehouseCode ? ctx.warehouses.get(c.line.warehouseCode) ?? null : null,
          })),
          tx
        );
      });
    }

    const q = taxQuarter(ctx, input.issueDate);
    if ((input.purchaseKind ?? "goods") === "goods") q.purchasesGoodsNet += subtotal;
    else q.purchasesServicesNet += subtotal;
    q.inputVat += taxTotal;
  }

  if (input.target === "overdue") {
    await db.update(bill).set({ status: "overdue" }).where(eq(bill.id, row.id));
  }

  return { id: row.id, number, total, contactId, issueDate: input.issueDate, lineIds: insertedLines.map((l) => l.id) };
}

/** Pay a bill ("made" payment) with a balanced GL entry via the shared helper. */
export async function payDemoBill(
  ctx: CafeMotoCtx,
  b: CreatedBill,
  opts: { date: string; amountCents?: number; bankKey: string; method?: "bank_transfer" | "cash" | "check" | "other"; reference: string }
): Promise<void> {
  const amount = opts.amountCents ?? b.total;
  const bank = ctx.bankAccounts.get(opts.bankKey);
  const paymentNumber = nextDocNumber(ctx, "payment", "PAY");

  await db.transaction(async (tx) => {
    const [p] = await tx
      .insert(payment)
      .values({
        organizationId: ctx.orgId,
        contactId: b.contactId,
        paymentNumber,
        type: "made",
        date: opts.date,
        amount,
        method: opts.method ?? "bank_transfer",
        reference: opts.reference,
        bankAccountId: bank?.id ?? null,
        currencyCode: "PHP",
        createdBy: ctx.ownerUserId,
      })
      .returning();
    await tx.insert(paymentAllocation).values({
      paymentId: p.id,
      documentType: "bill",
      documentId: b.id,
      amount,
    });
    const entry = await createPaymentJournalEntry(
      { organizationId: ctx.orgId, userId: ctx.ownerUserId },
      {
        type: "bill",
        reference: paymentNumber,
        amount,
        date: opts.date,
        bankAccountCode: bank?.chartCode ?? "1100",
      },
      tx
    );
    if (!entry) throw new Error(`Cafe Moto demo: payment ${paymentNumber} did not post`);
    await tx.update(payment).set({ journalEntryId: entry.id }).where(eq(payment.id, p.id));

    const [current] = await tx
      .select({ amountPaid: bill.amountPaid, total: bill.total })
      .from(bill)
      .where(eq(bill.id, b.id));
    const paid = (current?.amountPaid ?? 0) + amount;
    const due = Math.max(0, (current?.total ?? b.total) - paid);
    await tx
      .update(bill)
      .set({
        amountPaid: paid,
        amountDue: due,
        status: due <= 0 ? "paid" : "partial",
        paidAt: due <= 0 ? new Date(`${opts.date}T10:00:00Z`) : null,
        updatedAt: new Date(),
      })
      .where(eq(bill.id, b.id));
  });
  bump(ctx, "paymentsMade");
  bump(ctx, "journalEntries");
}

/** Load chart accounts into the context map (call after chart seeding). */
export async function loadAccounts(ctx: CafeMotoCtx): Promise<void> {
  const rows = await db.query.chartAccount.findMany({
    where: and(eq(chartAccount.organizationId, ctx.orgId)),
    columns: { id: true, code: true },
  });
  for (const r of rows) ctx.accounts.set(r.code, r.id);
}

/** Ensure a fiscal-year row exists (idempotent by year). */
export async function ensureFiscalYear(ctx: CafeMotoCtx, year: number, closed: boolean): Promise<string> {
  const existing = await db.query.fiscalYear.findFirst({
    where: and(eq(fiscalYear.organizationId, ctx.orgId), eq(fiscalYear.name, `FY ${year}`)),
  });
  if (existing) {
    ctx.fiscalYears.set(year, existing.id);
    return existing.id;
  }
  const [row] = await db
    .insert(fiscalYear)
    .values({
      organizationId: ctx.orgId,
      name: `FY ${year}`,
      startDate: `${year}-01-01`,
      endDate: `${year}-12-31`,
      isClosed: closed,
    })
    .returning();
  ctx.fiscalYears.set(year, row.id);
  bump(ctx, "fiscalYears");
  return row.id;
}
