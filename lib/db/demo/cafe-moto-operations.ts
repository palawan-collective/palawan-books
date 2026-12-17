/**
 * 100% Cafe Moto demo — ten months of trading history.
 *
 * Generates, in chronological order (so BIR register numbers run in date
 * order): opening balances, weekly POS summaries, OTA/guest/event invoices
 * and their payments, supplier bills and payments, stock movements,
 * month-end journals (rent, depreciation, commissions, deposits, advances),
 * loan amortisation, quarterly VAT settlements, then the procurement cycle
 * and inventory extras. Everything posts through production helpers or the
 * balance-checked `postJournal` — there is no path here that can create an
 * unbalanced entry.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../index";
import {
  assetRevaluation,
  assemblyOrder,
  chartAccount,
  journalEntry,
  journalLine,
  billOfMaterials,
  billPurchaseOrder,
  bomComponent,
  creditNote,
  creditNoteLine,
  customerCredit,
  cwipCost,
  debitNote,
  debitNoteLine,
  depreciationEntry,
  expenseClaim,
  expenseItem,
  fixedAsset,
  goodsReceipt,
  goodsReceiptLine,
  inventoryItem,
  inventoryTransfer,
  inventoryTransferLine,
  inventoryVariant,
  invoice,
  invoiceSignature,
  landedCostAllocation,
  landedCostComponent,
  landedCostLineAllocation,
  loanSchedule,
  lotBatch,
  priceList,
  priceListItem,
  purchaseOrder,
  purchaseOrderLine,
  purchaseRequisition,
  purchaseRequisitionLine,
  quote,
  quoteLine,
  serialNumber,
  stockTake,
  stockTakeLine,
  warehouseStock,
} from "../schema";
import {
  createCogsJournalEntry,
  createCreditNoteJournalEntry,
  createDebitNoteJournalEntry,
  createInventoryAdjustmentJournalEntry,
  reverseJournalEntry,
} from "@/lib/api/journal-automation";
import { computeLineAmounts } from "@/lib/api/tax-calculator";
import { setBirActor, setBirVoidReason } from "@/lib/bir/audit/with-actor";
import {
  addDays,
  addMonthsTo,
  bump,
  createDemoBill,
  createDemoInvoice,
  createDemoSalesReceipt,
  dateStr,
  monthRef,
  nextDocNumber,
  pad2,
  payDemoBill,
  payDemoInvoice,
  postJournal,
  quarterKeyOf,
  scale,
  type CafeMotoCtx,
  type CreatedBill,
  type CreatedInvoice,
  type DemoDocLine,
  type MonthRef,
} from "./cafe-moto-lib";
import {
  CAFE_MOTO_BOMS,
  CAFE_MOTO_CWIP_COSTS,
  CAFE_MOTO_FIXED_ASSETS,
  CAFE_MOTO_MENU,
  CAFE_MOTO_MONTHLY,
  CAFE_MOTO_OPENING,
  CAFE_MOTO_ROOMS,
  CAFE_MOTO_SEASONAL,
  P,
  REVENUE,
} from "./cafe-moto-data";

export interface OpsRefs {
  [key: string]: string;
}

export interface SeededAsset {
  id: string;
  name: string;
  assetAccountCode: string;
  depreciationAccountCode: string;
  accumulatedAccountCode: string;
  monthlyDepreciationCents: number;
  openingAccumulatedCents: number;
  costCents: number;
  status: string;
}

// ---------------------------------------------------------------------------
// Loans (pure amortisation, also used for the opening balance sheet)
// ---------------------------------------------------------------------------

export interface LoanRow {
  period: number;
  date: string;
  payment: number;
  principal: number;
  interest: number;
  remaining: number;
}

export function amortise(principalCents: number, annualRateBp: number, termMonths: number, startIso: string): LoanRow[] {
  const [y, m] = startIso.split("-").map(Number);
  const r = annualRateBp / 10000 / 12;
  const pmt = r > 0 ? Math.round((principalCents * r) / (1 - Math.pow(1 + r, -termMonths))) : Math.round(principalCents / termMonths);
  const rows: LoanRow[] = [];
  let bal = principalCents;
  for (let i = 1; i <= termMonths; i++) {
    const { year, month } = addMonthsTo(y, m, i - 1);
    const interest = Math.round(bal * r);
    let principal = pmt - interest;
    let payment = pmt;
    if (i === termMonths || principal >= bal) {
      principal = bal;
      payment = principal + interest;
    }
    bal -= principal;
    rows.push({ period: i, date: dateStr(year, month, 5), payment, principal, interest, remaining: bal });
    if (bal <= 0) break;
  }
  return rows;
}

function shiftedMonthStart(baseIso: string, deltaMonths: number): string {
  const [y, m] = baseIso.split("-").map(Number);
  const { year, month } = addMonthsTo(y, m, deltaMonths);
  return dateStr(year, month, 1);
}

// ---------------------------------------------------------------------------
// Opening balances
// ---------------------------------------------------------------------------

async function openingBalances(
  ctx: CafeMotoCtx,
  assets: SeededAsset[],
  loanRowsA: LoanRow[],
  loanRowsB: LoanRow[]
): Promise<void> {
  const opening = ctx.openingDate;
  const o = CAFE_MOTO_OPENING;

  const inventoryValue = await db.query.inventoryItem.findMany({
    where: eq(inventoryItem.organizationId, ctx.orgId),
    columns: { totalValue: true },
  });
  const inventoryCents = inventoryValue.reduce((s, r) => s + (r.totalValue ?? 0), 0);

  const remainingAt = (rows: LoanRow[]) => {
    let remaining = rows.length ? rows[0].remaining + rows[0].principal : 0;
    for (const r of rows) if (r.date < opening) remaining = r.remaining;
    return remaining;
  };

  const legs: Parameters<typeof postJournal>[1]["legs"] = [
    { code: "1000", debit: o.cashOnHandCents, description: "Cash on hand — front desk & café tills" },
    { code: "1010", debit: o.pettyCashCents, description: "Petty cash fund" },
    { code: "1100", debit: o.bankCurrentCents, description: "Bank — current account" },
    { code: "1110", debit: o.bankSavingsCents, description: "Bank — savings/reserve account" },
    { code: "1120", debit: o.gcashCents, description: "GCash wallet" },
    { code: "1130", debit: o.mayaCents, description: "Maya wallet" },
    { code: "1140", debit: o.otaClearingCents, description: "OTA settlements in transit" },
    { code: "1300", debit: inventoryCents, description: "Opening F&B, bar and housekeeping stock (per stock count)" },
    { code: "1420", debit: o.monthlyRentCents * o.prepaidRentMonths, description: `Prepaid rent — ${o.prepaidRentMonths} months paid ahead` },
    { code: "1400", debit: o.prepaidInsuranceCents, description: "Prepaid insurance (12-month policy)" },
  ];

  const grossByAccount = new Map<string, number>();
  const accumByAccount = new Map<string, number>();
  for (const a of assets) {
    if (a.costCents > 0) grossByAccount.set(a.assetAccountCode, (grossByAccount.get(a.assetAccountCode) ?? 0) + a.costCents);
    if (a.openingAccumulatedCents > 0)
      accumByAccount.set(a.accumulatedAccountCode, (accumByAccount.get(a.accumulatedAccountCode) ?? 0) + a.openingAccumulatedCents);
  }
  for (const [code, cents] of grossByAccount) legs.push({ code, debit: cents, description: "Property & equipment at cost" });
  for (const [code, cents] of accumByAccount) legs.push({ code, credit: cents, description: "Accumulated depreciation brought forward" });

  legs.push(
    { code: "2410", credit: o.guestDepositsHeldCents, description: "Guest ₱500 cash deposits held (24 guests in-house)" },
    { code: "2400", credit: o.unearnedBookingsCents, description: "Advance bookings for future stays" },
    { code: "2235", credit: o.statutoryPayableCents, description: "SSS/PhilHealth/Pag-IBIG payable — prior month" },
    { code: "2215", credit: o.withholdingCompPayableCents, description: "Withholding tax on compensation — prior month" },
    { code: "2700", credit: remainingAt(loanRowsA), description: "Renovation & equipment loan (long-term)" },
    { code: "2500", credit: remainingAt(loanRowsB), description: "Short-term working-capital loan" },
    { code: "3000", credit: o.ownerCapitalCents, description: "Owner's capital contribution (2024 opening + top-ups)" }
  );

  const debits = legs.reduce((s, l) => s + (l.debit ?? 0), 0);
  const credits = legs.reduce((s, l) => s + (l.credit ?? 0), 0);
  const retained = debits - credits;
  if (retained <= 0) throw new Error(`Cafe Moto demo: opening retained earnings would be ${retained} — check opening data`);
  legs.push({ code: "3100", credit: retained, description: "Retained earnings — profits since the 2024 opening" });

  await postJournal(ctx, {
    date: opening,
    description: "Opening balances — 100% Cafe Moto demo (mock opening trial balance)",
    sourceType: "opening_balance",
    reference: "OB-CAFEMOTO",
    legs,
  });
}

// ---------------------------------------------------------------------------
// Monthly trading
// ---------------------------------------------------------------------------

const TENDERS = [
  { bankKey: "bank-current", chartCode: "1100", shareBp: 3000 },
  { bankKey: "gcash", chartCode: "1120", shareBp: 3400 },
  { bankKey: "cash-drawer", chartCode: "1000", shareBp: 3100 },
  { bankKey: "maya", chartCode: "1130", shareBp: 500 },
];

function roomLinesForGross(grossCents: number, label: string): DemoDocLine[] {
  // Spread a peso room-revenue target across the six dorm types by bed mix.
  const totalBeds = CAFE_MOTO_ROOMS.reduce((s, r) => s + r.beds, 0);
  return CAFE_MOTO_ROOMS.map((r) => {
    const share = (grossCents * r.beds) / totalBeds;
    const qty = Math.max(1, Math.round(share / r.priceCents));
    return {
      description: `${r.label} — ${label}`,
      quantity: qty,
      unitPriceCents: r.priceCents,
      accountCode: REVENUE.room,
      tax: "vat" as const,
      itemCode: r.code,
      costCenterCode: "HOSTEL",
    };
  });
}

const OTA_CHANNELS = [
  { key: "booking-com", weight: 0.45, method: "bank_transfer" as const, bankKey: "bank-current" },
  { key: "agoda", weight: 0.3, method: "bank_transfer" as const, bankKey: "bank-current" },
  { key: "hostelworld", weight: 0.25, method: "bank_transfer" as const, bankKey: "bank-current" },
];

const GUEST_KEYS = ["guest-ana", "guest-Jonas", "guest-emma", "guest-kenji", "guest-Maria Clara"];

async function monthlySales(
  ctx: CafeMotoCtx,
  month: MonthRef,
  refs: OpsRefs,
  special: { ridersEventInvoice?: CreatedInvoice; bevBillForDebitNote?: CreatedBill }
): Promise<void> {
  const M = CAFE_MOTO_MONTHLY;
  const anchorDay = month.index === ctx.months.length - 1 ? Number(ctx.anchorDate.slice(8, 10)) : 31;
  const menu = (code: string) => CAFE_MOTO_MENU.find((m) => m.code === code)!;

  // ── Daily POS closes (sales receipts), one per trading day ──────────────
  // Daily Z-reads so "last night's close" always has a real receipt for any
  // date in the demo window. Monthly revenue targets are split evenly across
  // the days of the month (so the monthly totals match the old weekly shape).
  const daysInMonth = new Date(Date.UTC(month.year, month.month, 0)).getUTCDate();
  const lastDay = Math.min(anchorDay, daysInMonth);
  const daily = {
    restaurant: Math.round(scale(ctx, M.posRestaurantCents, month, CAFE_MOTO_SEASONAL) / daysInMonth),
    coffee: Math.round(scale(ctx, M.posCoffeeCents, month, CAFE_MOTO_SEASONAL) / daysInMonth),
    bar: Math.round(scale(ctx, M.posBarCents, month, CAFE_MOTO_SEASONAL) / daysInMonth),
    rooms: Math.round(scale(ctx, M.posRoomsWalkInCents, month, CAFE_MOTO_SEASONAL) / daysInMonth),
  };
  for (let day = 1; day <= lastDay; day++) {
    const date = dateStr(month.year, month.month, day);
    if (date > ctx.anchorDate) break;
    const lines: DemoDocLine[] = [
      { description: `Restaurant & café food sales — daily close ${date}`, quantity: 1, unitPriceCents: daily.restaurant, accountCode: REVENUE.restaurant, tax: "vat", costCenterCode: "RESTAURANT" },
      { description: `Specialty & Vietnamese coffee sales — daily close ${date}`, quantity: 1, unitPriceCents: daily.coffee, accountCode: REVENUE.coffee, tax: "vat", costCenterCode: "COFFEE" },
      { description: `Bar sales (beer & cocktails) — daily close ${date}`, quantity: 1, unitPriceCents: daily.bar, accountCode: REVENUE.bar, tax: "vat", costCenterCode: "BAR" },
      { description: `Walk-in beds & rooms — daily close ${date}`, quantity: 1, unitPriceCents: daily.rooms, accountCode: REVENUE.room, tax: "vat", costCenterCode: "HOSTEL" },
    ];
    await createDemoSalesReceipt(ctx, {
      date,
      contactKey: "walk-in",
      lines,
      tenders: TENDERS,
      notes: "Daily POS Z-read (demo). Tender mix: bank/card 30%, GCash 34%, cash 31%, Maya 5%.",
    });
  }

  // ── OTA channel invoices (rooms), issued at month-end ────────────────────
  const otaGross = scale(ctx, M.otaRoomsCents, month, CAFE_MOTO_SEASONAL);
  for (const ch of OTA_CHANNELS) {
    const issueDate = dateStr(month.year, month.month, Math.min(28, anchorDay));
    if (issueDate > ctx.anchorDate) continue;
    const inv = await createDemoInvoice(ctx, {
      contactKey: ch.key,
      issueDate,
      dueInDays: 15,
      target: "sent",
      lines: roomLinesForGross(Math.round(otaGross * ch.weight), `${month.label} stays via channel`),
      notes: `Gross room revenue for ${month.label}. Channel commission is expensed separately (5600) — never netted off VATable sales.`,
      reference: `OTA-${month.key}-${ch.key.toUpperCase()}`,
    });
    if (ch.key === "booking-com") refs[`otaBookingInv-${month.index}`] = inv.id;
    const payDate = addDays(issueDate, 12);
    if (payDate <= ctx.anchorDate && month.index < ctx.months.length - 1) {
      await payDemoInvoice(ctx, inv, { date: payDate, method: ch.method, bankKey: ch.bankKey, reference: `OTA payout ${month.key} (mock ref)` });
    }
    // Commission is a cost of the channel, booked gross.
    const commission = Math.round(otaGross * ch.weight * 0.15);
    if (commission > 0) {
      await postJournal(ctx, {
        date: issueDate,
        description: `OTA commission 15% — ${ch.key} ${month.label}`,
        sourceType: "manual",
        reference: `COMM-${month.key}`,
        legs: [
          { code: "5600", debit: commission, description: `Commission on ${month.label} room sales`, costCenterCode: "HOSTEL" },
          { code: "1100", credit: commission, description: "Settled against channel payout" },
        ],
      });
    }
  }

  // ── Delivery channel invoice ─────────────────────────────────────────────
  const grabDate = dateStr(month.year, month.month, Math.min(25, anchorDay));
  if (grabDate <= ctx.anchorDate) {
    const gross = scale(ctx, M.deliveryChannelCents, month, CAFE_MOTO_SEASONAL);
    const inv = await createDemoInvoice(ctx, {
      contactKey: "grabfood",
      issueDate: grabDate,
      dueInDays: 7,
      target: "sent",
      lines: [
        { description: `Delivery food sales — ${month.label}`, quantity: 1, unitPriceCents: Math.round(gross * 0.72), accountCode: REVENUE.restaurant, tax: "vat", costCenterCode: "RESTAURANT" },
        { description: `Delivery coffee & drinks — ${month.label}`, quantity: 1, unitPriceCents: Math.round(gross * 0.28), accountCode: REVENUE.coffee, tax: "vat", costCenterCode: "COFFEE" },
      ],
      notes: "Delivery-platform gross sales for the month (demo).",
    });
    const payDate = addDays(grabDate, 6);
    if (payDate <= ctx.anchorDate && month.index < ctx.months.length - 1) {
      await payDemoInvoice(ctx, inv, { date: payDate, method: "bank_transfer", bankKey: "bank-current", reference: `GrabFood settlement ${month.key} (mock)` });
    }
  }

  // ── Direct guest folios ──────────────────────────────────────────────────
  const guestKey = GUEST_KEYS[month.index % GUEST_KEYS.length];
  const guestDate = dateStr(month.year, month.month, Math.min(18, anchorDay));
  if (guestDate <= ctx.anchorDate) {
    const inv = await createDemoInvoice(ctx, {
      contactKey: guestKey,
      issueDate: guestDate,
      dueInDays: 0,
      target: "sent",
      lines: [
        ...roomLinesForGross(Math.round(scale(ctx, M.directRoomsCents, month, CAFE_MOTO_SEASONAL) * 0.6), "direct group booking"),
        { description: "Banana Pancakes — breakfast add-on ×6", quantity: 6, unitPriceCents: menu("BF-PANCAKES").priceCents, accountCode: REVENUE.restaurant, tax: "vat", itemCode: "BF-PANCAKES", costCenterCode: "RESTAURANT" },
        { description: "Laundry service (kg)", quantity: 12, unitPriceCents: P(80), accountCode: REVENUE.laundry, tax: "vat", itemCode: "SVC-LAUNDRY-KG", costCenterCode: "HOSTEL" },
      ],
      notes: "Guest folio settled at check-out. ₱500/bed cash deposit held and refunded in cash (see deposits journal).",
    });
    refs[`guestInv-${month.index}`] = inv.id;
    const payDate = addDays(guestDate, 2);
    if (payDate <= ctx.anchorDate && month.index < ctx.months.length - 1) {
      await payDemoInvoice(ctx, inv, {
        date: payDate,
        method: month.index % 2 === 0 ? "other" : "card",
        bankKey: month.index % 2 === 0 ? "gcash" : "bank-current",
        reference: month.index % 2 === 0 ? `GCash ref MOCK-${month.key}` : `Card batch MOCK-${month.key}`,
      });
    }
  }

  // ── Tours and transfers sold at the front desk ──────────────────────────
  const tourDate = dateStr(month.year, month.month, Math.min(22, anchorDay));
  if (tourDate <= ctx.anchorDate) {
    const tourGuest = GUEST_KEYS[(month.index + 2) % GUEST_KEYS.length];
    const inv = await createDemoInvoice(ctx, {
      contactKey: tourGuest,
      issueDate: tourDate,
      dueInDays: 0,
      target: "sent",
      lines: [
        { description: "Underground River Day Tour (per person)", quantity: 4 + (month.index % 3), unitPriceCents: P(2500), accountCode: REVENUE.tours, tax: "vat", itemCode: "TOUR-UG-RIVER", costCenterCode: "HOSTEL" },
        { description: "Honda Bay Island Hopping (per person)", quantity: 3, unitPriceCents: P(1800), accountCode: REVENUE.tours, tax: "vat", itemCode: "TOUR-HONDA-BAY", costCenterCode: "HOSTEL" },
        { description: "Airport Transfer, shared van (per person)", quantity: 5, unitPriceCents: P(300), accountCode: REVENUE.transfers, tax: "vat", itemCode: "TRF-AIRPORT", costCenterCode: "HOSTEL" },
        { description: "Cafe Moto T-Shirt", quantity: 2, unitPriceCents: P(450), accountCode: REVENUE.merchandise, tax: "vat", itemCode: "MERCH-TEE", costCenterCode: "HOSTEL" },
      ],
      notes: "Tours resold for partner operators; the operators' shares are billed to cost of tours (5070).",
    });
    const payDate = addDays(tourDate, 1);
    if (payDate <= ctx.anchorDate && month.index < ctx.months.length - 1) {
      await payDemoInvoice(ctx, inv, { date: payDate, method: "cash", bankKey: "cash-drawer", reference: "Paid at front desk (demo)" });
    }
  }

  // ── One-off story invoices, placed in their months ──────────────────────
  if (month.index === 1) {
    // USD wholesaler — multi-currency invoice, settled the following month.
    const inv = await createDemoInvoice(ctx, {
      contactKey: "usd-wholesaler",
      issueDate: dateStr(month.year, month.month, 15),
      dueInDays: 30,
      target: "sent",
      currencyCode: "USD",
      lines: [
        { description: "Wholesale bed-nights — package allotment (per bed-night, USD)", quantity: 120, unitPriceCents: 1150, accountCode: REVENUE.room, tax: "vat", costCenterCode: "HOSTEL" },
        { description: "Breakfast add-on for allotment guests (USD)", quantity: 120, unitPriceCents: 250, accountCode: REVENUE.restaurant, tax: "vat", costCenterCode: "RESTAURANT" },
      ],
      notes: "Foreign-currency demo invoice: the GL posts in ₱ at the seeded USD/PHP rate; settlement next month books any realised FX difference.",
    });
    refs.usdInvoice = inv.id;
    const payDate = dateStr(...(() => { const n = addMonthsTo(month.year, month.month, 1); return [n.year, n.month, 12] as const; })());
    if (payDate <= ctx.anchorDate) {
      await payDemoInvoice(ctx, inv, { date: payDate, method: "bank_transfer", bankKey: "bank-current", reference: "SWIFT MOCK-USD-001" });
    }
  }

  if (month.index === 2) {
    // Riders' club anniversary — the converted-quote event.
    const inv = await createDemoInvoice(ctx, {
      contactKey: "riders-club",
      issueDate: dateStr(month.year, month.month, 20),
      dueInDays: 15,
      target: "sent",
      lines: [
        { description: "Function area rental — club anniversary (full day)", quantity: 2, unitPriceCents: P(8000), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-VENUE-HALF", costCenterCode: "RESTAURANT" },
        { description: "Event catering, buffet (per head)", quantity: 60, unitPriceCents: P(550), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-CATER-HEAD", costCenterCode: "RESTAURANT" },
        { description: "Beer bucket", quantity: 18, unitPriceCents: menu("BAR-BUCKET").priceCents, accountCode: REVENUE.bar, tax: "vat", itemCode: "BAR-BUCKET", costCenterCode: "BAR" },
        { description: "10-bed mixed dorm beds for out-of-town riders (per bed-night)", quantity: 16, unitPriceCents: CAFE_MOTO_ROOMS[0].priceCents, accountCode: REVENUE.room, tax: "vat", itemCode: "BED-10MIX", costCenterCode: "HOSTEL" },
      ],
      notes: "Converted from the accepted quotation (see Quotes). Group/corporate event billing example.",
    });
    special.ridersEventInvoice = inv;
    refs.ridersEventInvoice = inv.id;
    await payDemoInvoice(ctx, inv, { date: addDays(inv.issueDate, 10), method: "bank_transfer", bankKey: "bank-current", reference: "Riders club cheque MOCK-1001" });
  }

  if (month.index === 3) {
    // Birthday event paid in two instalments (partial → paid).
    const inv = await createDemoInvoice(ctx, {
      contactKey: "guest-Maria Clara",
      issueDate: dateStr(month.year, month.month, 12),
      dueInDays: 14,
      target: "sent",
      lines: [
        { description: "Function area rental (half day)", quantity: 1, unitPriceCents: P(8000), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-VENUE-HALF", costCenterCode: "RESTAURANT" },
        { description: "Event catering (per head)", quantity: 35, unitPriceCents: P(550), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-CATER-HEAD", costCenterCode: "RESTAURANT" },
      ],
      notes: "50% down-payment on booking, balance on the event day — two payments on one invoice.",
    });
    const half = Math.floor(inv.amountDue / 2);
    await payDemoInvoice(ctx, inv, { date: addDays(inv.issueDate, 1), amountCents: half, method: "other", bankKey: "gcash", reference: "GCash down-payment (mock)" });
    await payDemoInvoice(ctx, inv, { date: addDays(inv.issueDate, 13), amountCents: inv.amountDue - half, method: "cash", bankKey: "cash-drawer", reference: "Balance on event day (demo)" });
  }

  if (month.index === 4) {
    // VAT-exempt example (mock non-profit feeding programme).
    const inv = await createDemoInvoice(ctx, {
      contactKey: "ngo",
      issueDate: dateStr(month.year, month.month, 16),
      dueInDays: 30,
      target: "sent",
      lines: [
        { description: "Community feeding programme meals (mock VAT-exempt classification)", quantity: 150, unitPriceCents: P(180), accountCode: REVENUE.events, tax: "exempt", costCenterCode: "RESTAURANT" },
      ],
      notes: "DEMO classification only. VAT-exempt sale: no output VAT, and input VAT on related purchases would not be creditable — confirm any real exemption with the accountant.",
    });
    await payDemoInvoice(ctx, inv, { date: addDays(inv.issueDate, 20), method: "bank_transfer", bankKey: "bank-current", reference: "NGO disbursement MOCK-501" });
  }

  if (month.index === 5) {
    // Zero-rated example (mock PEZA-style buyer).
    const inv = await createDemoInvoice(ctx, {
      contactKey: "peza-buyer",
      issueDate: dateStr(month.year, month.month, 18),
      dueInDays: 30,
      target: "sent",
      lines: [
        { description: "Staff accommodation block — bed-nights (mock zero-rated sale)", quantity: 80, unitPriceCents: CAFE_MOTO_ROOMS[3].priceCents, accountCode: REVENUE.room, tax: "zero", costCenterCode: "HOSTEL" },
      ],
      notes: "DEMO classification only. Zero-rated (0%) is NOT exempt: it still belongs in the VAT return and input VAT stays recoverable.",
    });
    const payDate = addDays(inv.issueDate, 28);
    if (payDate <= ctx.anchorDate) {
      await payDemoInvoice(ctx, inv, { date: payDate, method: "bank_transfer", bankKey: "bank-current", reference: "PEZA buyer MOCK wire" });
    }
  }

  if (month.index === 6) {
    // Corporate event with 2% Expanded Withholding Tax withheld by the buyer.
    const inv = await createDemoInvoice(ctx, {
      contactKey: "riders-club",
      issueDate: dateStr(month.year, month.month, 21),
      dueInDays: 15,
      target: "sent",
      ewtWithheld: true,
      lines: [
        { description: "Corporate team-building package — venue and catering", quantity: 30, unitPriceCents: P(950), accountCode: REVENUE.events, tax: "vat", costCenterCode: "RESTAURANT" },
        { description: "10-bed female dorm beds for participants (per bed-night)", quantity: 20, unitPriceCents: CAFE_MOTO_ROOMS[1].priceCents, accountCode: REVENUE.room, tax: "vat", itemCode: "BED-10FEM", costCenterCode: "HOSTEL" },
      ],
      notes: "The corporate buyer withholds 2% EWT on the net-of-VAT amount and issues BIR Form 2307. The withheld tax sits in Creditable Withholding Tax Receivable (1260) — it is an asset, never a discount. Left unpaid in the demo so the 2307 workflow can be tested on settlement.",
    });
    refs.ewtInvoice = inv.id;
    const [sig] = await db
      .insert(invoiceSignature)
      .values({
        invoiceId: inv.id,
        token: `demo-sig-${inv.id}`,
        signerName: "Paolo Gutierrez (MOCK)",
        signerEmail: "paolo@example.com",
        status: "signed",
        signedAt: new Date(`${inv.issueDate}T15:30:00Z`),
        ipAddress: "203.0.113.10",
        userAgent: "Mozilla/5.0 (demo data)",
        signatureDataUrl: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><text x='5' y='20'>Paolo Gutierrez (MOCK demo signature)</text></svg>",
        requestedAt: new Date(`${inv.issueDate}T09:05:00Z`),
      })
      .returning();
    refs.signedInvoiceSignature = sig.id;
  }

  if (month.index === 7) {
    // Voided invoice: issued in error (wrong guest), then voided with a
    // reversing journal — the BIR register keeps a VOID row for its number.
    const inv = await createDemoInvoice(ctx, {
      contactKey: "guest-kenji",
      issueDate: dateStr(month.year, month.month, 9),
      dueInDays: 7,
      target: "sent",
      lines: [
        { description: "4-bed mixed dorm bed-nights (wrong guest — issued in error)", quantity: 6, unitPriceCents: CAFE_MOTO_ROOMS[3].priceCents, accountCode: REVENUE.room, tax: "vat", itemCode: "BED-04MIX", costCenterCode: "HOSTEL" },
      ],
      notes: "VOIDED — folio charged to the wrong guest. The number stays in the BIR register as VOID; gaps are not allowed.",
    });
    refs.voidInvoice = inv.id;
    const [row] = await db.select().from(invoice).where(eq(invoice.id, inv.id));
    await db.transaction(async (tx) => {
      await setBirActor(tx, { userId: ctx.ownerUserId, ipAddress: null, userAgent: "cafe-moto demo seeder" });
      await setBirVoidReason(tx, "Issued to the wrong guest (demo void)");
      await tx.update(invoice).set({ status: "void", updatedAt: new Date() }).where(eq(invoice.id, inv.id));
    });
    if (row?.journalEntryId) {
      const originalId = row.journalEntryId;
      await db.transaction(async (tx) =>
        reverseJournalEntry(
          { organizationId: ctx.orgId, userId: ctx.ownerUserId },
          { entryId: originalId, date: month.end, description: "Reversal — invoice voided (wrong guest, demo)", sourceType: "invoice_void", sourceId: inv.id },
          tx
        )
      );
      bump(ctx, "journalEntries");
    }
    // The void also backed out of the demo's 2550Q working totals.
    // (Kept simple: amounts were small; the GL reversal above is the truth.)

    // Credit note against the same month's Booking.com invoice (rate error).
    const otaInvId = refs[`otaBookingInv-${month.index}`];
    const cnLines = [
      { description: "Rate correction — 6-bed female dorm overcharged (credit)", quantity: 10, unitPriceCents: P(100), accountCode: REVENUE.room, tax: "vat" as const },
    ];
    const cnComputed = cnLines.map((l) => {
      const gross = Math.round(l.quantity * l.unitPriceCents);
      const { amount, taxAmount } = computeLineAmounts(gross, ctx.taxRateBp[l.tax], true);
      return { ...l, amount, taxAmount };
    });
    const cnSubtotal = cnComputed.reduce((s, c) => s + c.amount, 0);
    const cnTax = cnComputed.reduce((s, c) => s + c.taxAmount, 0);
    const cnNumber = nextDocNumber(ctx, "credit_note", "CN");
    const cnDate = dateStr(month.year, month.month, Math.min(29, anchorDay));
    const [cn] = await db
      .insert(creditNote)
      .values({
        organizationId: ctx.orgId,
        contactId: ctx.contacts.get("booking-com")!,
        creditNoteNumber: cnNumber,
        issueDate: cnDate,
        status: "sent",
        invoiceId: otaInvId ?? null,
        amountApplied: 0,
        amountRemaining: cnSubtotal + cnTax,
        subtotal: cnSubtotal,
        taxTotal: cnTax,
        total: cnSubtotal + cnTax,
        currencyCode: "PHP",
        createdBy: ctx.ownerUserId,
      })
      .returning();
    await db.insert(creditNoteLine).values(
      cnComputed.map((c, i) => ({
        creditNoteId: cn.id,
        description: c.description,
        quantity: c.quantity * 100,
        unitPrice: c.unitPriceCents,
        accountId: ctx.accounts.get(c.accountCode) ?? null,
        taxRateId: ctx.taxRateIds[c.tax],
        taxAmount: c.taxAmount,
        amount: c.amount,
        sortOrder: i,
      }))
    );
    const cnEntry = await createCreditNoteJournalEntry(
      { organizationId: ctx.orgId, userId: ctx.ownerUserId },
      {
        creditNoteNumber: cnNumber,
        total: cnSubtotal + cnTax,
        taxTotal: cnTax,
        date: cnDate,
        lines: cnComputed.map((c) => ({ accountId: ctx.accounts.get(c.accountCode) ?? null, amount: c.amount, taxAmount: c.taxAmount })),
      }
    );
    if (cnEntry) {
      await db.update(creditNote).set({ journalEntryId: cnEntry.id }).where(eq(creditNote.id, cn.id));
      bump(ctx, "journalEntries");
    }
    await db.insert(customerCredit).values({
      organizationId: ctx.orgId,
      contactId: ctx.contacts.get("booking-com")!,
      sourceType: "credit_note",
      date: cnDate,
      currencyCode: "PHP",
      originalAmount: cnSubtotal + cnTax,
      amountRemaining: cnSubtotal + cnTax,
      status: "open",
      journalEntryId: cnEntry?.id ?? null,
      notes: `Open credit from credit note ${cnNumber} — apply against the next channel invoice.`,
      createdBy: ctx.ownerUserId,
    });
    bump(ctx, "creditNotes");
    refs.creditNote = cn.id;
  }

  if (month.index === 8) {
    // Overdue folio (extended stay, guest left a balance) + deposit invoice.
    const inv = await createDemoInvoice(ctx, {
      contactKey: "guest-liam",
      issueDate: dateStr(month.year, month.month, 6),
      dueInDays: 3,
      target: "overdue",
      lines: [
        { description: "3-bed mixed dorm bed-nights — extended stay", quantity: 14, unitPriceCents: CAFE_MOTO_ROOMS[5].priceCents, accountCode: REVENUE.room, tax: "vat", itemCode: "BED-03MIX", costCenterCode: "HOSTEL" },
        { description: "Cafe Moto Enamel Mug", quantity: 1, unitPriceCents: P(250), accountCode: REVENUE.merchandise, tax: "vat", itemCode: "MERCH-MUG", costCenterCode: "HOSTEL" },
      ],
      notes: "Guest extended twice and checked out with this balance open — the demo's overdue receivable for aging/reminder testing.",
    });
    refs.overdueInvoice = inv.id;

    const dep = await createDemoInvoice(ctx, {
      contactKey: "dive-shop",
      issueDate: dateStr(month.year, month.month, 14),
      dueInDays: 7,
      target: "sent",
      invoiceType: "deposit",
      depositPercent: 5000,
      lines: [
        { description: "Deposit — dive-course group booking, 20 bed-nights (50%)", quantity: 20, unitPriceCents: CAFE_MOTO_ROOMS[0].priceCents, accountCode: REVENUE.room, tax: "vat", itemCode: "BED-10MIX", costCenterCode: "HOSTEL" },
      ],
      notes: "Deposit-type invoice example for next month's dive-course group.",
    });
    await payDemoInvoice(ctx, dep, { date: addDays(dep.issueDate, 3), method: "bank_transfer", bankKey: "bank-current", reference: "Dive group deposit (mock)" });
    refs.depositInvoice = dep.id;
  }

  if (month.index === ctx.months.length - 1) {
    // Current-month work-in-progress so every status filter has data today.
    const d1 = dateStr(month.year, month.month, Math.min(3, anchorDay));
    const draft = await createDemoInvoice(ctx, {
      contactKey: "guest-emma",
      issueDate: d1,
      target: "draft",
      lines: [
        { description: "10-bed female dorm bed-nights (draft folio — still in-house)", quantity: 5, unitPriceCents: CAFE_MOTO_ROOMS[1].priceCents, accountCode: REVENUE.room, tax: "vat", itemCode: "BED-10FEM", costCenterCode: "HOSTEL" },
      ],
      notes: "DRAFT — guest still in-house. Send/finalise from the UI to watch the BIR number get allocated.",
    });
    refs.draftInvoice = draft.id;
    const pending = await createDemoInvoice(ctx, {
      contactKey: "riders-club",
      issueDate: d1,
      target: "pending_approval",
      lines: [
        { description: "Monthly riders' meetup — catering (per head)", quantity: 25, unitPriceCents: P(550), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-CATER-HEAD", costCenterCode: "RESTAURANT" },
      ],
      notes: "Awaiting manager approval before it can be sent.",
    });
    refs.pendingInvoice = pending.id;
    await createDemoInvoice(ctx, {
      contactKey: "guest-ana",
      issueDate: d1,
      target: "rejected",
      lines: [
        { description: "Function area rental (rejected draft — wrong date quoted)", quantity: 1, unitPriceCents: P(8000), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-VENUE-HALF", costCenterCode: "RESTAURANT" },
      ],
      notes: "REJECTED in approval — superseded by a corrected quote.",
    });
    // Fresh advance booking taken this month for a future stay.
    const advanceGross = P(18500);
    const adv = computeLineAmounts(advanceGross, ctx.taxRateBp.vat, true);
    await postJournal(ctx, {
      date: d1,
      description: "Advance booking received — future group stay (unearned)",
      sourceType: "manual",
      reference: "ADV-BOOKING",
      legs: [
        { code: "1100", debit: advanceGross, description: "Advance payment received by bank transfer" },
        { code: "2400", credit: advanceGross, description: "Unearned revenue — recognised on check-in" },
      ],
    });
    void adv;
  }
}

async function monthlyPurchases(
  ctx: CafeMotoCtx,
  month: MonthRef,
  special: { bevBillForDebitNote?: CreatedBill },
  refs: OpsRefs
): Promise<void> {
  const M = CAFE_MOTO_MONTHLY;
  const fullMonths = ctx.months.length - 1;
  const anchorDay = month.index === fullMonths ? Number(ctx.anchorDate.slice(8, 10)) : 31;
  const supplierSi = (key: string) => `${key.slice(0, 3).toUpperCase()}-SI-${month.key}-${pad2(month.index + 1)} (MOCK)`;

  const payIfDue = async (bill: CreatedBill, bankKey: string, lagDays = 6, partial = false) => {
    const payDate = addDays(bill.issueDate, lagDays);
    if (month.index >= fullMonths - 0 && month.index === fullMonths) return; // current month: leave open
    if (payDate > ctx.anchorDate) return;
    await payDemoBill(ctx, bill, {
      date: payDate,
      bankKey,
      amountCents: partial ? Math.floor(bill.total / 2) : undefined,
      reference: `Payment ${bill.number} (mock ref)`,
      method: bankKey === "gcash" ? "other" : "bank_transfer",
    });
  };

  // Fresh ingredients straight to cost of sales (periodic for perishables).
  const fresh = scale(ctx, M.freshPurchasesCents, month, CAFE_MOTO_SEASONAL);
  const meatBill = await createDemoBill(ctx, {
    contactKey: "meat-supplier",
    issueDate: dateStr(month.year, month.month, Math.min(5, anchorDay)),
    dueInDays: 7,
    target: "received",
    supplierInvoiceNumber: supplierSi("meat-supplier"),
    lines: [
      { description: "Beef chuck, pork, chicken — weekly deliveries", quantity: 1, unitPriceCents: Math.round(fresh * 0.42), accountCode: "5000", tax: "vat", costCenterCode: "KITCHEN" },
    ],
    purchaseKind: "goods",
  });
  await payIfDue(meatBill, "bank-current");

  const seafoodBill = await createDemoBill(ctx, {
    contactKey: "seafood-supplier",
    issueDate: dateStr(month.year, month.month, Math.min(12, anchorDay)),
    dueInDays: 7,
    target: month.index === 8 ? "overdue" : "received",
    supplierInvoiceNumber: supplierSi("seafood-supplier"),
    lines: [
      { description: "Tuna belly, shrimp, squid — market catch", quantity: 1, unitPriceCents: Math.round(fresh * 0.33), accountCode: "5000", tax: "vat", costCenterCode: "KITCHEN" },
    ],
    notes: month.index === 8 ? "Deliberately left overdue in the demo for AP-aging testing." : undefined,
    purchaseKind: "goods",
  });
  if (month.index !== 8) await payIfDue(seafoodBill, "gcash");
  else refs.overdueBill = seafoodBill.id;

  const marketBill = await createDemoBill(ctx, {
    contactKey: "public-market",
    issueDate: dateStr(month.year, month.month, Math.min(19, anchorDay)),
    dueInDays: 0,
    target: "received",
    supplierInvoiceNumber: supplierSi("public-market"),
    lines: [
      { description: "Vegetables, fruit, rice and eggs — public market runs (non-VAT vendor)", quantity: 1, unitPriceCents: Math.round(fresh * 0.25), accountCode: "5000", tax: "noVat", costCenterCode: "KITCHEN" },
    ],
    notes: "Non-VAT market vendor: no input VAT to claim — recorded at the No VAT rate, not 12%.",
    purchaseKind: "goods",
  });
  await payIfDue(marketBill, "gcash", 1);

  // Supermarket: consumables to expense + milk/condensed into stock.
  const superBill = await createDemoBill(ctx, {
    contactKey: "supermarket",
    issueDate: dateStr(month.year, month.month, Math.min(8, anchorDay)),
    dueInDays: 15,
    target: "received",
    supplierInvoiceNumber: supplierSi("supermarket"),
    lines: [
      { description: "Cheese, pasta, oil, sugar and dry goods", quantity: 1, unitPriceCents: Math.round(scale(ctx, P(22000), month, CAFE_MOTO_SEASONAL)), accountCode: "5000", tax: "vat", costCenterCode: "KITCHEN" },
      { description: "Fresh Milk (litre)", quantity: 45, unitPriceCents: P(95), accountCode: "1300", tax: "vat", itemCode: "STK-MILK-FRESH", warehouseCode: "WH-KITCHEN" },
      { description: "Condensed Milk (can 380g)", quantity: 24, unitPriceCents: P(62), accountCode: "1300", tax: "vat", itemCode: "STK-CONDENSED", warehouseCode: "WH-KITCHEN" },
      { description: "Housekeeping & guest supplies consumed", quantity: 1, unitPriceCents: Math.round(scale(ctx, M.housekeepingSuppliesCents, month, CAFE_MOTO_SEASONAL)), accountCode: "5030", tax: "vat", costCenterCode: "HOUSEKEEPING" },
    ],
    purchaseKind: "goods",
  });
  await payIfDue(superBill, "bank-current", 12, month.index === 8);

  // Beverages: perpetual stock purchases.
  const bevBill = await createDemoBill(ctx, {
    contactKey: "beverages",
    issueDate: dateStr(month.year, month.month, Math.min(6, anchorDay)),
    dueInDays: 15,
    target: "received",
    supplierInvoiceNumber: supplierSi("beverages"),
    lines: [
      { description: "San Miguel Pale Pilsen (case of 24)", quantity: 20, unitPriceCents: P(1150), accountCode: "1300", tax: "vat", itemCode: "STK-BEER-PILSEN-CASE", warehouseCode: "WH-BAR" },
      { description: "San Miguel Light (case of 24)", quantity: 8, unitPriceCents: P(1190), accountCode: "1300", tax: "vat", itemCode: "STK-BEER-LIGHT-CASE", warehouseCode: "WH-BAR" },
      { description: "Soft Drinks in Can (case of 24)", quantity: 6, unitPriceCents: P(790), accountCode: "1300", tax: "vat", itemCode: "STK-SODA-CANS", warehouseCode: "WH-BAR" },
      { description: "Bottled Water 500ml (case of 24)", quantity: 8, unitPriceCents: P(330), accountCode: "1300", tax: "vat", itemCode: "STK-WATER-500-CASE", warehouseCode: "WH-BAR" },
      { description: "Local Dark Rum 750ml (bottle)", quantity: 6, unitPriceCents: P(210), accountCode: "1300", tax: "vat", itemCode: "STK-RUM-DARK-750", warehouseCode: "WH-BAR" },
    ],
    purchaseKind: "goods",
  });
  if (month.index === 7) special.bevBillForDebitNote = bevBill;
  await payIfDue(bevBill, "bank-current", 14);

  // Coffee beans (FIFO items).
  const coffeeBill = await createDemoBill(ctx, {
    contactKey: "coffee-roaster",
    issueDate: dateStr(month.year, month.month, Math.min(10, anchorDay)),
    dueInDays: 15,
    target: "received",
    supplierInvoiceNumber: supplierSi("coffee-roaster"),
    lines: [
      { description: "Coffee Beans — House Blend (kg)", quantity: 16, unitPriceCents: P(650), accountCode: "1300", tax: "vat", itemCode: "STK-COFFEE-BEANS", warehouseCode: "WH-KITCHEN" },
      { description: "Coffee Beans — Vietnamese Robusta (kg)", quantity: 10, unitPriceCents: P(540), accountCode: "1300", tax: "vat", itemCode: "STK-COFFEE-ROBUSTA", warehouseCode: "WH-KITCHEN" },
    ],
    purchaseKind: "goods",
  });
  await payIfDue(coffeeBill, "bank-current", 13);

  // Bakery (banh mi baguettes + buns) straight to COGS.
  const bakeryBill = await createDemoBill(ctx, {
    contactKey: "bakery",
    issueDate: dateStr(month.year, month.month, Math.min(15, anchorDay)),
    dueInDays: 15,
    target: "received",
    supplierInvoiceNumber: supplierSi("bakery"),
    lines: [
      { description: "Banh mi baguettes and burger buns — daily bakes for the month", quantity: 1, unitPriceCents: Math.round(scale(ctx, P(9400), month, CAFE_MOTO_SEASONAL)), accountCode: "5000", tax: "vat", costCenterCode: "KITCHEN" },
    ],
    purchaseKind: "goods",
  });
  await payIfDue(bakeryBill, "gcash", 10);

  // Utilities & services.
  const paleco = await createDemoBill(ctx, {
    contactKey: "PALECO",
    issueDate: dateStr(month.year, month.month, Math.min(24, anchorDay)),
    dueInDays: 10,
    target: "received",
    supplierInvoiceNumber: `MOCK-KWH-${month.key}`,
    lines: [
      { description: `Electricity — ${month.label} (≈4,800 kWh, dorm AC + kitchen)`, quantity: 1, unitPriceCents: Math.round(scale(ctx, M.electricityCents, month, CAFE_MOTO_SEASONAL)), accountCode: "5210", tax: "vat", costCenterCode: "ADMIN" },
    ],
    purchaseKind: "services",
  });
  await payIfDue(paleco, "bank-current", 9);

  const water = await createDemoBill(ctx, {
    contactKey: "water-district",
    issueDate: dateStr(month.year, month.month, Math.min(22, anchorDay)),
    dueInDays: 15,
    target: "received",
    supplierInvoiceNumber: `MOCK-WTR-${month.key}`,
    lines: [
      { description: `Water — ${month.label}`, quantity: 1, unitPriceCents: Math.round(scale(ctx, M.waterCents, month, CAFE_MOTO_SEASONAL)), accountCode: "5220", tax: "noVat", costCenterCode: "ADMIN" },
    ],
    purchaseKind: "services",
  });
  await payIfDue(water, "gcash", 12);

  const PLDT = await createDemoBill(ctx, {
    contactKey: "PLDT",
    issueDate: dateStr(month.year, month.month, Math.min(16, anchorDay)),
    dueInDays: 20,
    target: "received",
    supplierInvoiceNumber: `MOCK-FIBR-${month.key}`,
    lines: [
      { description: "Business fibre internet — guest Wi-Fi is a core amenity", quantity: 1, unitPriceCents: M.internetCents, accountCode: "5230", tax: "vat", costCenterCode: "ADMIN" },
    ],
    purchaseKind: "services",
  });
  await payIfDue(PLDT, "bank-current", 18);

  // Tour-operator direct costs follow tours sold.
  const tourOps = await createDemoBill(ctx, {
    contactKey: "tour-operator",
    issueDate: dateStr(month.year, month.month, Math.min(26, anchorDay)),
    dueInDays: 7,
    target: "received",
    supplierInvoiceNumber: supplierSi("tour-operator"),
    lines: [
      { description: `Partner share of tours & transfers sold — ${month.label}`, quantity: 1, unitPriceCents: Math.round(scale(ctx, P(26800), month, CAFE_MOTO_SEASONAL)), accountCode: "5070", tax: "vat", costCenterCode: "HOSTEL" },
    ],
    purchaseKind: "services",
  });
  await payIfDue(tourOps, "bank-current", 7);

  // Accounting retainer (also represented by a recurring template).
  const acct = await createDemoBill(ctx, {
    contactKey: "accounting-firm",
    issueDate: dateStr(month.year, month.month, Math.min(27, anchorDay)),
    dueInDays: 15,
    target: "received",
    supplierInvoiceNumber: `MOCK-RET-${month.key}`,
    lines: [
      { description: "Monthly accounting & BIR filing retainer", quantity: 1, unitPriceCents: M.accountingRetainerCents, accountCode: "5720", tax: "vat", costCenterCode: "ADMIN" },
    ],
    purchaseKind: "services",
  });
  await payIfDue(acct, "bank-current", 14);

  // Rent: prepaid for the first 3 months, billed monthly afterwards.
  if (month.index < CAFE_MOTO_OPENING.prepaidRentMonths) {
    await postJournal(ctx, {
      date: dateStr(month.year, month.month, 1),
      description: `Rent expense — ${month.label} (from prepaid rent)`,
      sourceType: "manual",
      reference: `RENT-${month.key}`,
      legs: [
        { code: "5200", debit: CAFE_MOTO_OPENING.monthlyRentCents, description: "Monthly rent — North National Highway property", costCenterCode: "ADMIN" },
        { code: "1420", credit: CAFE_MOTO_OPENING.monthlyRentCents, description: "Prepaid rent released" },
      ],
    });
  } else {
    const rent = await createDemoBill(ctx, {
      contactKey: "landlord",
      issueDate: dateStr(month.year, month.month, 1),
      dueInDays: 5,
      target: "received",
      supplierInvoiceNumber: `MOCK-RENT-${month.key}`,
      lines: [
        { description: `Rent — North National Highway café/hostel property, ${month.label}`, quantity: 1, unitPriceCents: CAFE_MOTO_OPENING.monthlyRentCents, accountCode: "5200", tax: "noVat", costCenterCode: "ADMIN" },
      ],
      notes: "Demo: lessor modelled as non-VAT. In real life rent paid by a business is generally subject to 5% creditable withholding (Form 0619E/1601EQ) — bills have no withholding field, so confirm the treatment with the accountant.",
      purchaseKind: "services",
    });
    await payIfDue(rent, "bank-current", 4);
  }

  // Small recurring operational bills.
  if (month.index % 2 === 0) {
    const lpg = await createDemoBill(ctx, {
      contactKey: "lpg-dealer",
      issueDate: dateStr(month.year, month.month, Math.min(13, anchorDay)),
      dueInDays: 0,
      target: "received",
      supplierInvoiceNumber: supplierSi("lpg-dealer"),
      lines: [
        { description: "LPG tank exchange 11kg ×4 and generator fuel", quantity: 1, unitPriceCents: Math.round(scale(ctx, M.lpgFuelCents, month, CAFE_MOTO_SEASONAL)), accountCode: "5240", tax: "vat", costCenterCode: "KITCHEN" },
      ],
      purchaseKind: "goods",
    });
    await payIfDue(lpg, "gcash", 1);
  }
  if (month.index % 3 === 1) {
    const repairs = await createDemoBill(ctx, {
      contactKey: "hotel-supplies",
      issueDate: dateStr(month.year, month.month, Math.min(17, anchorDay)),
      dueInDays: 30,
      target: "received",
      supplierInvoiceNumber: supplierSi("hotel-supplies"),
      lines: [
        { description: "Repairs & maintenance materials (plumbing/electrical consumables)", quantity: 1, unitPriceCents: Math.round(scale(ctx, M.repairsCents, month, CAFE_MOTO_SEASONAL)), accountCode: "5250", tax: "vat", costCenterCode: "ADMIN" },
      ],
      purchaseKind: "goods",
    });
    await payIfDue(repairs, "bank-current", 20);
  }
  if (month.index % 3 === 2) {
    const ads = await createDemoBill(ctx, {
      contactKey: "merch-printer",
      issueDate: dateStr(month.year, month.month, Math.min(11, anchorDay)),
      dueInDays: 15,
      target: "received",
      supplierInvoiceNumber: supplierSi("merch-printer"),
      lines: [
        { description: "Menu reprints, signage and sticker packs", quantity: 1, unitPriceCents: Math.round(scale(ctx, M.marketingCents, month, CAFE_MOTO_SEASONAL)), accountCode: "5610", tax: "vat", costCenterCode: "RESTAURANT" },
      ],
      purchaseKind: "goods",
    });
    await payIfDue(ads, "gcash", 9);
  }

  // Current-month bills waiting in the approval queue.
  if (month.index === fullMonths) {
    const pendingBill = await createDemoBill(ctx, {
      contactKey: "hotel-supplies",
      issueDate: dateStr(month.year, month.month, Math.min(4, anchorDay)),
      target: "pending_approval",
      supplierInvoiceNumber: "MOCK-LINEN-RESTOCK",
      lines: [
        { description: "Dorm Bed Linen Set", quantity: 24, unitPriceCents: P(620), accountCode: "1300", tax: "vat", itemCode: "STK-LINEN-SET", warehouseCode: "WH-HOSTEL" },
        { description: "Bath Towels", quantity: 40, unitPriceCents: P(180), accountCode: "1300", tax: "vat", itemCode: "STK-TOWEL-BATH", warehouseCode: "WH-HOSTEL" },
      ],
      notes: "Above the ₱50,000 auto-approval threshold once VAT is added? No — routed to the GM under the demo approval workflow either way, so the approvals inbox has work.",
    });
    refs.pendingBill = pendingBill.id;
    const draftBill = await createDemoBill(ctx, {
      contactKey: "beverages",
      issueDate: dateStr(month.year, month.month, Math.min(5, anchorDay)),
      target: "draft",
      lines: [
        { description: "Tequila Blanco 750ml (bottle) — awaiting delivery receipt", quantity: 4, unitPriceCents: P(890), accountCode: "1300", tax: "vat", itemCode: "STK-TEQUILA-750", warehouseCode: "WH-BAR" },
      ],
      notes: "DRAFT — encode the supplier invoice number when the delivery arrives.",
    });
    refs.draftBill = draftBill.id;
  }
}

async function monthEndJournals(
  ctx: CafeMotoCtx,
  month: MonthRef,
  assets: SeededAsset[],
  loans: { id: string; rows: LoanRow[]; liabilityCode: string; name: string }[]
): Promise<void> {
  const end = month.index === ctx.months.length - 1 ? ctx.anchorDate : month.end;
  const isCurrent = month.index === ctx.months.length - 1;
  if (isCurrent) return; // month-end pack runs when the month closes

  // Banking the month's takings: most of the cash-drawer and e-wallet POS
  // money is deposited/swept to the current account, leaving working floats.
  // (Without this the demo bank account would drift overdrawn while the till
  // hoards millions — a story problem, not an accounting one.)
  {
    // Balance-aware: sweep whatever has actually accumulated above the
    // working floats, so no wallet can ever be swept below zero.
    const floats: Record<string, number> = { "1000": P(60000), "1120": P(180000), "1130": P(15000) };
    const rows = await db
      .select({
        code: chartAccount.code,
        bal: sql<number>`coalesce(sum(${journalLine.debitAmount} - ${journalLine.creditAmount}), 0)`,
      })
      .from(journalLine)
      .innerJoin(journalEntry, eq(journalEntry.id, journalLine.journalEntryId))
      .innerJoin(chartAccount, eq(chartAccount.id, journalLine.accountId))
      .where(
        and(
          eq(journalEntry.organizationId, ctx.orgId),
          eq(journalEntry.status, "posted"),
          inArray(chartAccount.code, Object.keys(floats))
        )
      )
      .groupBy(chartAccount.code);
    const legs: { code: string; debit?: number; credit?: number; description: string }[] = [];
    let totalSweep = 0;
    for (const r of rows) {
      const sweep = Math.max(0, Number(r.bal) - (floats[r.code] ?? 0));
      if (sweep > 0) {
        totalSweep += sweep;
        legs.push({ code: r.code, credit: sweep, description: `Swept to bank (float of ${r.code} retained)` });
      }
    }
    if (totalSweep > 0) {
      legs.unshift({ code: "1100", debit: totalSweep, description: "Deposited to the current account" });
      await postJournal(ctx, {
        date: end,
        description: `Cash and e-wallet takings banked — ${month.label}`,
        sourceType: "bank_deposit",
        reference: `BANKING-${month.key}`,
        legs,
      });
    }
  }

  // Stock consumption (perpetual COGS for bar/coffee/dairy SKUs).
  const consumption: { code: string; qty: number }[] = [
    { code: "STK-BEER-PILSEN-CASE", qty: 17 },
    { code: "STK-BEER-LIGHT-CASE", qty: 7 },
    { code: "STK-SODA-CANS", qty: 5 },
    { code: "STK-WATER-500-CASE", qty: 7 },
    { code: "STK-RUM-DARK-750", qty: 5 },
    { code: "STK-COFFEE-BEANS", qty: 14 },
    { code: "STK-COFFEE-ROBUSTA", qty: 8 },
    { code: "STK-MILK-FRESH", qty: 38 },
    { code: "STK-CONDENSED", qty: 22 },
  ];
  await db.transaction(async (tx) => {
    const entry = await createCogsJournalEntry(
      { organizationId: ctx.orgId, userId: ctx.ownerUserId },
      {
        reference: `CONSUMPTION-${month.key}`,
        date: end,
        lines: consumption
          .map((c) => {
            const item = ctx.items.get(c.code);
            return item ? { inventoryItemId: item.id, quantity: c.qty * 100 } : null;
          })
          .filter((x): x is { inventoryItemId: string; quantity: number } => x !== null),
      },
      tx
    );
    if (entry) bump(ctx, "journalEntries");
  });

  // Depreciation (one entry per asset streams into one monthly journal).
  const depLegsByKey = new Map<string, number>();
  const accumLegsByKey = new Map<string, number>();
  for (const a of assets) {
    if (a.monthlyDepreciationCents <= 0 || a.status === "in_progress") continue;
    const disposedMidWindow = a.status === "disposed" && month.index >= 4;
    if (disposedMidWindow) continue;
    depLegsByKey.set(a.depreciationAccountCode, (depLegsByKey.get(a.depreciationAccountCode) ?? 0) + a.monthlyDepreciationCents);
    accumLegsByKey.set(a.accumulatedAccountCode, (accumLegsByKey.get(a.accumulatedAccountCode) ?? 0) + a.monthlyDepreciationCents);
    await db.insert(depreciationEntry).values({
      fixedAssetId: a.id,
      date: month.end,
      periodStart: month.start,
      periodEnd: month.end,
      amount: a.monthlyDepreciationCents,
    });
    bump(ctx, "depreciationEntries");
  }
  const depLegs = [
    ...[...depLegsByKey.entries()].map(([code, cents]) => ({ code, debit: cents, description: `Depreciation — ${month.label}` })),
    ...[...accumLegsByKey.entries()].map(([code, cents]) => ({ code, credit: cents, description: `Depreciation — ${month.label}` })),
  ];
  if (depLegs.length) {
    const depEntryId = await postJournal(ctx, {
      date: end,
      description: `Depreciation — ${month.label}`,
      sourceType: "depreciation",
      reference: `DEP-${month.key}`,
      legs: depLegs,
    });
    // Stamp the month's depreciation rows with the journal for drill-down.
    await db
      .update(depreciationEntry)
      .set({ journalEntryId: depEntryId })
      .where(
        and(
          eq(depreciationEntry.periodStart, month.start),
          inArray(depreciationEntry.fixedAssetId, assets.map((x) => x.id))
        )
      );
  }

  // Loan payments falling in this month.
  for (const l of loans) {
    for (const row of l.rows) {
      if (row.date.slice(0, 7) !== month.key || row.date < ctx.openingDate) continue;
      await postJournal(ctx, {
        date: row.date,
        description: `${l.name} — amortisation #${row.period}`,
        sourceType: "loan_payment",
        reference: `LOAN-${row.period}`,
        legs: [
          { code: l.liabilityCode, debit: row.principal, description: "Principal" },
          { code: "5910", debit: row.interest, description: "Interest" },
          { code: "1100", credit: row.payment, description: "Auto-debit from current account" },
        ],
      });
      await db
        .update(loanSchedule)
        .set({ posted: true })
        .where(and(eq(loanSchedule.loanId, l.id), eq(loanSchedule.periodNumber, row.period)));
    }
  }

  // Insurance release, guest deposits churn, advance-booking recognition,
  // and e-wallet/card gateway fees.
  await postJournal(ctx, {
    date: end,
    description: `Insurance amortisation — ${month.label}`,
    sourceType: "manual",
    reference: `INS-${month.key}`,
    legs: [
      { code: "5400", debit: Math.round(CAFE_MOTO_OPENING.prepaidInsuranceCents / 12), description: "Monthly insurance expense" },
      { code: "1400", credit: Math.round(CAFE_MOTO_OPENING.prepaidInsuranceCents / 12), description: "Prepaid insurance released" },
    ],
  });

  const depositsIn = P(500) * (46 + month.index * 2);
  const depositsOut = P(500) * (44 + month.index * 2);
  await postJournal(ctx, {
    date: end,
    description: `Guest cash deposits received — ${month.label} (₱500/bed)`,
    sourceType: "manual",
    reference: `DEP-IN-${month.key}`,
    legs: [
      { code: "1000", debit: depositsIn, description: "Cash deposits held at check-in" },
      { code: "2410", credit: depositsIn, description: "Deposits held for in-house guests" },
    ],
  });
  await postJournal(ctx, {
    date: end,
    description: `Guest deposits refunded at check-out — ${month.label}`,
    sourceType: "manual",
    reference: `DEP-OUT-${month.key}`,
    legs: [
      { code: "2410", debit: depositsOut, description: "Deposits released" },
      { code: "1000", credit: depositsOut, description: "Cash refunded" },
    ],
  });

  const advanceGross = scale(ctx, P(42000), month, CAFE_MOTO_SEASONAL);
  const advSplit = computeLineAmounts(advanceGross, ctx.taxRateBp.vat, true);
  await postJournal(ctx, {
    date: end,
    description: `Advance bookings recognised on check-in — ${month.label}`,
    sourceType: "manual",
    reference: `ADV-REC-${month.key}`,
    legs: [
      { code: "2400", debit: advanceGross, description: "Unearned revenue released" },
      { code: "4000", credit: advSplit.amount, description: "Room revenue earned (net of VAT)", costCenterCode: "HOSTEL" },
      { code: "2200", credit: advSplit.taxAmount, description: "Output VAT on recognised advances" },
    ],
  });
  // Keep the demo 2550Q totals in step with this manual recognition.
  const q = ctx.taxByQuarter.get(quarterKeyOf(end));
  if (q) {
    q.vatableSalesNet += advSplit.amount;
    q.outputVat += advSplit.taxAmount;
  }
  await postJournal(ctx, {
    date: end,
    description: `New advance bookings received — ${month.label}`,
    sourceType: "manual",
    reference: `ADV-NEW-${month.key}`,
    legs: [
      { code: "1100", debit: advanceGross, description: "Advance payments (bank/GCash settled to bank)" },
      { code: "2400", credit: advanceGross, description: "Unearned revenue — future stays" },
    ],
  });

  const fees = scale(ctx, CAFE_MOTO_MONTHLY.gatewayFeesCents, month, CAFE_MOTO_SEASONAL);
  await postJournal(ctx, {
    date: end,
    description: `Card & e-wallet transaction fees — ${month.label}`,
    sourceType: "manual",
    reference: `FEES-${month.key}`,
    legs: [
      { code: "5900", debit: fees, description: "GCash/Maya/card MDR netted by the gateways" },
      { code: "1120", credit: fees, description: "Fees deducted from wallet settlements" },
    ],
  });
}

/** Quarterly VAT settlement (2550Q): clear output/input to VAT Payable, then pay. */
async function vatSettlements(ctx: CafeMotoCtx): Promise<void> {
  const settled = new Set<string>();
  for (const month of ctx.months) {
    const qKey = quarterKeyOf(month.end);
    const quarterEndMonth = (Math.floor((month.month - 1) / 3) + 1) * 3;
    if (month.month !== quarterEndMonth || settled.has(qKey)) continue;
    const fileDate = addDays(month.end, 25); // 2550Q is due 25 days after the quarter
    if (fileDate > ctx.anchorDate) continue;
    const totals = ctx.taxByQuarter.get(qKey);
    if (!totals || (totals.outputVat === 0 && totals.inputVat === 0)) continue;
    settled.add(qKey);
    const legs: Parameters<typeof postJournal>[1]["legs"] = [
      { code: "2200", debit: totals.outputVat, description: `Output VAT cleared — ${qKey}` },
    ];
    if (totals.inputVat > 0) legs.push({ code: "1500", credit: totals.inputVat, description: `Input VAT applied — ${qKey}` });
    const net = totals.outputVat - totals.inputVat;
    if (net > 0) legs.push({ code: "2240", credit: net, description: `Net VAT payable — ${qKey} (2550Q clearing)` });
    else if (net < 0) legs.push({ code: "1500", debit: -net, description: `Excess input VAT carried forward — ${qKey}` });
    await postJournal(ctx, {
      date: month.end,
      description: `VAT settlement — ${qKey} (BIR Form 2550Q, demo figures)`,
      sourceType: "tax_settlement",
      reference: `2550Q-${qKey}`,
      legs,
    });
    if (net > 0) {
      await postJournal(ctx, {
        date: fileDate,
        description: `VAT paid to BIR — ${qKey} 2550Q (mock filing reference)`,
        sourceType: "tax_payment",
        reference: `MOCK-2550Q-${qKey}`,
        legs: [
          { code: "2240", debit: net, description: "VAT payable settled (2550Q clearing)" },
          { code: "1100", credit: net, description: "Paid via bank (eFPS in real life)" },
        ],
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Quotes, procurement cycle, expenses, inventory extras
// ---------------------------------------------------------------------------

async function quotes(ctx: CafeMotoCtx, refs: OpsRefs, special: { ridersEventInvoice?: CreatedInvoice }): Promise<void> {
  const mk = async (input: {
    contactKey: string;
    issueDate: string;
    expiryDays: number;
    status: "draft" | "sent" | "accepted" | "declined" | "expired" | "converted";
    lines: DemoDocLine[];
    title: string;
    convertedInvoiceId?: string | null;
  }) => {
    const computed = input.lines.map((l) => {
      const gross = Math.round(l.quantity * l.unitPriceCents);
      const { amount, taxAmount } = computeLineAmounts(gross, ctx.taxRateBp[l.tax], true);
      return { line: l, amount, taxAmount };
    });
    const subtotal = computed.reduce((s, c) => s + c.amount, 0);
    const taxTotal = computed.reduce((s, c) => s + c.taxAmount, 0);
    const number = nextDocNumber(ctx, "quote", "QT");
    const [row] = await db
      .insert(quote)
      .values({
        organizationId: ctx.orgId,
        contactId: ctx.contacts.get(input.contactKey)!,
        quoteNumber: number,
        reference: input.title,
        issueDate: input.issueDate,
        expiryDate: addDays(input.issueDate, input.expiryDays),
        status: input.status,
        subtotal,
        taxTotal,
        total: subtotal + taxTotal,
        currencyCode: "PHP",
        notes: "Prices are VAT-inclusive. 50% down-payment to confirm; balance on the event/check-in date. (Demo quotation.)",
        convertedInvoiceId: input.convertedInvoiceId ?? null,
        sentAt: input.status === "draft" ? null : new Date(`${input.issueDate}T09:00:00Z`),
        createdBy: ctx.ownerUserId,
      })
      .returning();
    await db.insert(quoteLine).values(
      computed.map((c, i) => ({
        quoteId: row.id,
        description: c.line.description,
        quantity: Math.round(c.line.quantity * 100),
        unitPrice: c.line.unitPriceCents,
        accountId: ctx.accounts.get(c.line.accountCode) ?? null,
        taxRateId: ctx.taxRateIds[c.line.tax],
        taxAmount: c.taxAmount,
        amount: c.amount,
        inventoryItemId: c.line.itemCode ? ctx.items.get(c.line.itemCode)?.id ?? null : null,
        sortOrder: i,
      }))
    );
    bump(ctx, "quotes");
    return row.id;
  };

  const m2 = ctx.months[2];
  const m7 = ctx.months[7];
  const m8 = ctx.months[8];
  const m9 = ctx.months[ctx.months.length - 1];

  const cateringLines: DemoDocLine[] = [
    { description: "Function area rental — club anniversary", quantity: 2, unitPriceCents: P(8000), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-VENUE-HALF" },
    { description: "Event catering (per head)", quantity: 60, unitPriceCents: P(550), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-CATER-HEAD" },
  ];
  refs.convertedQuote = await mk({
    contactKey: "riders-club",
    issueDate: dateStr(m2.year, m2.month, 5),
    expiryDays: 14,
    status: "converted",
    title: "Riders Club Anniversary — venue & catering",
    lines: cateringLines,
    convertedInvoiceId: special.ridersEventInvoice?.id ?? null,
  });
  refs.acceptedQuote = await mk({
    contactKey: "dive-shop",
    issueDate: dateStr(m8.year, m8.month, 8),
    expiryDays: 21,
    status: "accepted",
    title: "Dive-course group — 20 bed-nights + breakfast",
    lines: [
      { description: "10-bed mixed dorm bed-nights", quantity: 20, unitPriceCents: CAFE_MOTO_ROOMS[0].priceCents, accountCode: REVENUE.room, tax: "vat", itemCode: "BED-10MIX" },
      { description: "Tapsilog breakfast (per person)", quantity: 20, unitPriceCents: P(240), accountCode: REVENUE.restaurant, tax: "vat", itemCode: "BF-SILOG-TAPA" },
    ],
  });
  await mk({
    contactKey: "guest-Maria Clara",
    issueDate: dateStr(m7.year, m7.month, 12),
    expiryDays: 10,
    status: "declined",
    title: "Intimate wedding reception, 80 guests",
    lines: [
      { description: "Event catering (per head)", quantity: 80, unitPriceCents: P(650), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-CATER-HEAD" },
    ],
  });
  await mk({
    contactKey: "guest-emma",
    issueDate: dateStr(m7.year, m7.month, 3),
    expiryDays: 7,
    status: "expired",
    title: "Yoga-group long stay (quote lapsed)",
    lines: roomLinesForGross(P(28000), "yoga group — 7 nights"),
  });
  refs.sentQuote = await mk({
    contactKey: "ngo",
    issueDate: dateStr(m9.year, m9.month, Math.min(6, Number(ctx.anchorDate.slice(8, 10)))),
    expiryDays: 30,
    status: "sent",
    title: "Volunteer orientation — venue + meals for 40",
    lines: [
      { description: "Function area rental (half day)", quantity: 1, unitPriceCents: P(8000), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-VENUE-HALF" },
      { description: "Event catering (per head)", quantity: 40, unitPriceCents: P(450), accountCode: REVENUE.events, tax: "vat", itemCode: "EVT-CATER-HEAD" },
    ],
  });
  await mk({
    contactKey: "usd-wholesaler",
    issueDate: dateStr(m9.year, m9.month, Math.min(8, Number(ctx.anchorDate.slice(8, 10)))),
    expiryDays: 45,
    status: "draft",
    title: "Next-season wholesale allotment (draft)",
    lines: [
      { description: "Wholesale bed-night allotment", quantity: 150, unitPriceCents: P(560), accountCode: REVENUE.room, tax: "vat", itemCode: "BED-10MIX" },
    ],
  });
}

async function procurementAndExpenses(ctx: CafeMotoCtx, refs: OpsRefs, special: { bevBillForDebitNote?: CreatedBill }): Promise<void> {
  const m8 = ctx.months[8];
  const m9 = ctx.months[ctx.months.length - 1];
  const d = (month: MonthRef, day: number) => dateStr(month.year, month.month, Math.min(day, Number(ctx.anchorDate.slice(8, 10))));

  // ── Requisitions ─────────────────────────────────────────────────────────
  const reqDefs: {
    status: "draft" | "submitted" | "approved" | "rejected" | "converted";
    priority: "low" | "normal" | "high" | "urgent";
    note: string;
    lines: { itemCode: string; qty: number }[];
    month: MonthRef;
    day: number;
  }[] = [
    { status: "converted", priority: "normal", note: " Monthly beverage restock — raised by the F&B supervisor, converted to the beverages PO below.", lines: [{ itemCode: "STK-BEER-PILSEN-CASE", qty: 20 }, { itemCode: "STK-BEER-LIGHT-CASE", qty: 8 }], month: m8, day: 2 },
    { status: "approved", priority: "high", note: "Coffee beans for the holiday rush.", lines: [{ itemCode: "STK-COFFEE-BEANS", qty: 20 }], month: m9, day: 3 },
    { status: "submitted", priority: "urgent", note: "Tequila is below reorder point — bar cannot serve margaritas without it.", lines: [{ itemCode: "STK-TEQUILA-750", qty: 6 }], month: m9, day: 5 },
    { status: "rejected", priority: "low", note: "Duplicate of the linen restock already on order — rejected by the GM.", lines: [{ itemCode: "STK-LINEN-SET", qty: 12 }], month: m9, day: 4 },
  ];
  for (const def of reqDefs) {
    const number = nextDocNumber(ctx, "requisition", "PR");
    const [req] = await db
      .insert(purchaseRequisition)
      .values({
        organizationId: ctx.orgId,
        requisitionNumber: number,
        requestedBy: ctx.usersByKey.get("bookkeeper") ?? ctx.ownerUserId,
        status: def.status,
        requestDate: d(def.month, def.day),
        requiredDate: addDays(d(def.month, def.day), 7),
        notes: `[F&B · priority ${def.priority}] ${def.note.trim()}`,
        approvedBy: def.status === "approved" || def.status === "rejected" || def.status === "converted" ? ctx.usersByKey.get("manager") ?? null : null,
        approvedAt: def.status === "approved" || def.status === "converted" ? new Date(`${d(def.month, def.day)}T14:00:00Z`) : null,
        rejectedAt: def.status === "rejected" ? new Date(`${d(def.month, def.day)}T14:00:00Z`) : null,
        rejectionReason: def.status === "rejected" ? "Duplicate of a restock already on order" : null,
      })
      .returning();
    await db.insert(purchaseRequisitionLine).values(
      def.lines.map((l) => {
        const item = ctx.items.get(l.itemCode)!;
        return {
          requisitionId: req.id,
          description: l.itemCode,
          quantity: l.qty * 100,
          unitPrice: item.purchasePrice,
          amount: l.qty * item.purchasePrice,
        };
      })
    );
    bump(ctx, "purchaseRequisitions");
    if (def.status === "submitted") refs.pendingRequisition = req.id;
  }

  // ── Purchase orders + one full receipt/bill/landed-cost cycle ───────────
  const poDefs: {
    contactKey: string;
    status: "draft" | "sent" | "partial" | "received" | "void";
    month: MonthRef;
    day: number;
    lines: { itemCode: string; qty: number; received: number; billed: number; warehouse: string }[];
    note?: string;
  }[] = [
    {
      contactKey: "beverages",
      status: "received",
      month: m8,
      day: 4,
      lines: [
        { itemCode: "STK-BEER-PILSEN-CASE", qty: 20, received: 20, billed: 20, warehouse: "WH-BAR" },
        { itemCode: "STK-BEER-LIGHT-CASE", qty: 8, received: 8, billed: 8, warehouse: "WH-BAR" },
      ],
      note: "Fully received and billed — the 3-way-match example (PO → GRN → bill).",
    },
    {
      contactKey: "coffee-roaster",
      status: "partial",
      month: m9,
      day: 4,
      lines: [{ itemCode: "STK-COFFEE-BEANS", qty: 20, received: 12, billed: 0, warehouse: "WH-KITCHEN" }],
      note: "Partial delivery — balance follows next roast day.",
    },
    {
      contactKey: "hotel-supplies",
      status: "sent",
      month: m9,
      day: 6,
      lines: [{ itemCode: "STK-KEYCARD", qty: 4, received: 0, billed: 0, warehouse: "WH-HOSTEL" }],
    },
    { contactKey: "meat-supplier", status: "draft", month: m9, day: 7, lines: [{ itemCode: "STK-BEEF-CHUCK", qty: 40, received: 0, billed: 0, warehouse: "WH-KITCHEN" }] },
    { contactKey: "beverages", status: "void", month: m8, day: 18, lines: [{ itemCode: "STK-VODKA-750", qty: 6, received: 0, billed: 0, warehouse: "WH-BAR" }], note: "Cancelled — supplier could not confirm the price." },
  ];

  let cyclePoId: string | null = null;
  let cyclePoLines: { id: string; itemCode: string; qty: number; unitPrice: number }[] = [];
  for (const def of poDefs) {
    const number = nextDocNumber(ctx, "purchase_order", "PO");
    const computed = def.lines.map((l) => {
      const item = ctx.items.get(l.itemCode)!;
      const net = l.qty * item.purchasePrice;
      const { taxAmount } = computeLineAmounts(net, ctx.taxRateBp.vat, false);
      return { ...l, unitPrice: item.purchasePrice, amount: net, taxAmount };
    });
    const subtotal = computed.reduce((s, c) => s + c.amount, 0);
    const taxTotal = computed.reduce((s, c) => s + c.taxAmount, 0);
    const [po] = await db
      .insert(purchaseOrder)
      .values({
        organizationId: ctx.orgId,
        contactId: ctx.contacts.get(def.contactKey)!,
        poNumber: number,
        issueDate: d(def.month, def.day),
        deliveryDate: addDays(d(def.month, def.day), 5),
        sentAt: def.status === "draft" ? null : new Date(`${d(def.month, def.day)}T08:00:00Z`),
        status: def.status,
        notes: def.note ?? null,
        subtotal,
        taxTotal,
        total: subtotal + taxTotal,
        currencyCode: "PHP",
        createdBy: ctx.ownerUserId,
      })
      .returning();
    const inserted = await db
      .insert(purchaseOrderLine)
      .values(
        computed.map((c, i) => ({
          purchaseOrderId: po.id,
          description: c.itemCode,
          quantity: c.qty * 100,
          quantityReceived: c.received * 100,
          quantityBilled: c.billed * 100,
          unitPrice: c.unitPrice,
          accountId: ctx.accounts.get("1300") ?? null,
          taxRateId: ctx.taxRateIds.vat,
          taxAmount: c.taxAmount,
          amount: c.amount,
          inventoryItemId: ctx.items.get(c.itemCode)?.id ?? null,
          warehouseId: ctx.warehouses.get(c.warehouse) ?? null,
          sortOrder: i,
        }))
      )
      .returning();
    bump(ctx, "purchaseOrders");
    if (def.status === "received") {
      cyclePoId = po.id;
      cyclePoLines = inserted.map((row, i) => ({ id: row.id, itemCode: computed[i].itemCode, qty: computed[i].qty, unitPrice: computed[i].unitPrice }));
    }
  }

  if (cyclePoId) {
    const grnNumber = nextDocNumber(ctx, "goods_receipt", "GRN");
    const grnDate = d(m8, 9);
    const [grn] = await db
      .insert(goodsReceipt)
      .values({
        organizationId: ctx.orgId,
        receiptNumber: grnNumber,
        purchaseOrderId: cyclePoId,
        contactId: ctx.contacts.get("beverages")!,
        status: "billed",
        date: grnDate,
        notes: "All cases counted and in good condition. Empties returned: 18 cases.",
        createdBy: ctx.ownerUserId,
      })
      .returning();
    const grnLines = await db
      .insert(goodsReceiptLine)
      .values(
        cyclePoLines.map((l) => ({
          goodsReceiptId: grn.id,
          inventoryItemId: ctx.items.get(l.itemCode)?.id ?? null,
          description: l.itemCode,
          purchaseOrderLineId: l.id,
          quantityReceived: l.qty * 100,
          unitCost: l.unitPrice,
          warehouseId: ctx.warehouses.get("WH-BAR") ?? null,
        }))
      )
      .returning();
    bump(ctx, "goodsReceipts");

    const cycleBill = await createDemoBill(ctx, {
      contactKey: "beverages",
      issueDate: d(m8, 11),
      dueInDays: 15,
      target: "received",
      supplierInvoiceNumber: "BEV-SI-CYCLE (MOCK)",
      lines: cyclePoLines.map((l, i) => ({
        description: l.itemCode,
        quantity: l.qty,
        unitPriceCents: l.unitPrice,
        accountCode: "1300",
        tax: "vat" as const,
        itemCode: l.itemCode,
        warehouseCode: "WH-BAR",
        goodsReceiptLineId: grnLines[i]?.id ?? null,
      })),
      notes: "Billed from GRN — PO, receipt and bill quantities match (3-way match).",
    });
    await db.insert(billPurchaseOrder).values({ billId: cycleBill.id, purchaseOrderId: cyclePoId });
    await payDemoBill(ctx, cycleBill, { date: d(m8, 20), bankKey: "bank-current", reference: "3-way match payment (mock)" });
    refs.cycleBill = cycleBill.id;

    // Landed cost: ₱1,500 delivery fee allocated by value across the lines.
    const freight = P(1500);
    const [lc] = await db
      .insert(landedCostAllocation)
      .values({
        organizationId: ctx.orgId,
        name: "LC-BEVERAGES-DELIVERY — motorcycle-truck delivery fee spread by value",
        allocationMethod: "by_value",
        status: "allocated",
        totalCostAmount: freight,
        billId: cycleBill.id,
        purchaseOrderId: cyclePoId,
        allocatedAt: new Date(`${grnDate}T16:00:00Z`),
        createdBy: ctx.ownerUserId,
      })
      .returning();
    const [lcComponent] = await db
      .insert(landedCostComponent)
      .values({
        allocationId: lc.id,
        description: "Delivery fee — beverages run",
        amount: freight,
        accountId: ctx.accounts.get("1300") ?? null,
      })
      .returning();
    const totalValue = cycleBill.lineIds.length
      ? cyclePoLines.reduce((s, l) => s + l.qty * l.unitPrice, 0)
      : 0;
    let allocated = 0;
    for (let i = 0; i < cycleBill.lineIds.length; i++) {
      const share = i === cycleBill.lineIds.length - 1 ? freight - allocated : Math.round((freight * cyclePoLines[i].qty * cyclePoLines[i].unitPrice) / totalValue);
      allocated += share;
      await db.insert(landedCostLineAllocation).values({
        allocationId: lc.id,
        componentId: lcComponent.id,
        purchaseOrderLineId: cyclePoLines[i].id,
        allocatedAmount: share,
        allocationBasis: cyclePoLines[i].qty * cyclePoLines[i].unitPrice, // value basis (cents)
      });
    }
    bump(ctx, "landedCosts");
  }

  // ── Debit note: supplier overcharged on one beverage bill ───────────────
  if (special.bevBillForDebitNote) {
    const dnDate = d(m8, 14);
    const dnLines = [{ description: "Price correction — Pilsen cases billed at ₱1,250 instead of ₱1,150 (20 cases)", quantity: 20, unitPriceCents: P(100), accountCode: "1300" }];
    const computed = dnLines.map((l) => {
      const { amount, taxAmount } = computeLineAmounts(l.quantity * l.unitPriceCents, ctx.taxRateBp.vat, false);
      return { ...l, amount, taxAmount };
    });
    const subtotal = computed.reduce((s, c) => s + c.amount, 0);
    const taxTotal = computed.reduce((s, c) => s + c.taxAmount, 0);
    const number = nextDocNumber(ctx, "debit_note", "DN");
    const [dn] = await db
      .insert(debitNote)
      .values({
        organizationId: ctx.orgId,
        contactId: ctx.contacts.get("beverages")!,
        debitNoteNumber: number,
        issueDate: dnDate,
        status: "sent",
        billId: special.bevBillForDebitNote.id,
        amountApplied: 0,
        amountRemaining: subtotal + taxTotal,
        sentAt: new Date(`${dnDate}T10:00:00Z`),
        subtotal,
        taxTotal,
        total: subtotal + taxTotal,
        currencyCode: "PHP",
        createdBy: ctx.ownerUserId,
      })
      .returning();
    await db.insert(debitNoteLine).values(
      computed.map((c, i) => ({
        debitNoteId: dn.id,
        description: c.description,
        quantity: c.quantity * 100,
        unitPrice: c.unitPriceCents,
        accountId: ctx.accounts.get(c.accountCode) ?? null,
        taxRateId: ctx.taxRateIds.vat,
        taxAmount: c.taxAmount,
        amount: c.amount,
        sortOrder: i,
      }))
    );
    const entry = await createDebitNoteJournalEntry(
      { organizationId: ctx.orgId, userId: ctx.ownerUserId },
      {
        debitNoteNumber: number,
        total: subtotal + taxTotal,
        taxTotal,
        date: dnDate,
        lines: computed.map((c) => ({ accountId: ctx.accounts.get(c.accountCode) ?? null, amount: c.amount, taxAmount: c.taxAmount })),
      }
    );
    if (entry) {
      await db.update(debitNote).set({ journalEntryId: entry.id }).where(eq(debitNote.id, dn.id));
      bump(ctx, "journalEntries");
      // The credit reduced inventory in the GL; keep the item's book value in step.
      const pilsenId = ctx.items.get("STK-BEER-PILSEN-CASE")?.id;
      if (pilsenId) {
        const row = await db.query.inventoryItem.findFirst({ where: eq(inventoryItem.id, pilsenId) });
        if (row && row.quantityOnHand > 0) {
          const newValue = Math.max(0, row.totalValue - subtotal);
          await db
            .update(inventoryItem)
            .set({ totalValue: newValue, averageCost: Math.round(newValue / row.quantityOnHand) })
            .where(eq(inventoryItem.id, pilsenId));
        }
      }
    }
    bump(ctx, "debitNotes");
    refs.debitNote = dn.id;
  }

  // ── Expense claims (out-of-pocket staff claims + mileage) ───────────────
  const expenseDefs: {
    userKey: string;
    status: "draft" | "submitted" | "approved" | "rejected" | "paid";
    month: MonthRef;
    day: number;
    description: string;
    accountCode: string;
    amountCents: number;
    taxKind: "vat" | "noVat";
    mileage?: { distanceKmX100: number; ratePerKmCents: number };
    payFrom?: string;
  }[] = [
    { userKey: "frontdesk", status: "paid", month: m8, day: 12, description: "Tricycle fares and market-run supplies (reimburse)", accountCode: "5990", amountCents: P(1240), taxKind: "noVat", payFrom: "1010" },
    { userKey: "bookkeeper", status: "paid", month: m8, day: 15, description: "Office supplies and printer ink", accountCode: "5300", amountCents: P(2860), taxKind: "vat", payFrom: "1010" },
    { userKey: "manager", status: "paid", month: ctx.months[6], day: 9, description: "Motorbike fuel for supply runs — 42.00 km at ₱12/km", accountCode: "5240", amountCents: P(504), taxKind: "noVat", mileage: { distanceKmX100: 4200, ratePerKmCents: P(12) }, payFrom: "1000" },
    { userKey: "frontdesk", status: "approved", month: m9, day: 3, description: "Replacement padlocks bought at the hardware store", accountCode: "5030", amountCents: P(960), taxKind: "vat" },
    { userKey: "bookkeeper", status: "submitted", month: m9, day: 5, description: "Business-permit renewal run to City Hall (transport + photocopies)", accountCode: "5410", amountCents: P(780), taxKind: "noVat" },
    { userKey: "manager", status: "rejected", month: m9, day: 2, description: "Personal phone load — not a business expense", accountCode: "5230", amountCents: P(300), taxKind: "noVat" },
    { userKey: "frontdesk", status: "draft", month: m9, day: 6, description: "Guest-relations supplies (draft — receipts still to attach)", accountCode: "5060", amountCents: P(640), taxKind: "vat" },
    { userKey: "manager", status: "paid", month: ctx.months[4], day: 19, description: "Emergency plumbing parts for the 10-bed dorm bathroom", accountCode: "5250", amountCents: P(4310), taxKind: "vat", payFrom: "1000" },
  ];
  for (const def of expenseDefs) {
    const [claim] = await db
      .insert(expenseClaim)
      .values({
        organizationId: ctx.orgId,
        submittedBy: ctx.usersByKey.get(def.userKey) ?? ctx.ownerUserId,
        title: def.description,
        description: "Demo out-of-pocket expense claim",
        status: def.status,
        totalAmount: def.amountCents,
        currencyCode: "PHP",
        approvedBy: def.status === "paid" || def.status === "approved" ? ctx.usersByKey.get("manager") ?? null : null,
        approvedAt: def.status === "paid" || def.status === "approved" ? new Date(`${addDays(d(def.month, def.day), 1)}T09:00:00Z`) : null,
        paidAt: def.status === "paid" ? new Date(`${addDays(d(def.month, def.day), 1)}T15:00:00Z`) : null,
        rejectedAt: def.status === "rejected" ? new Date(`${addDays(d(def.month, def.day), 1)}T09:00:00Z`) : null,
        rejectionReason: def.status === "rejected" ? "Not a business expense" : null,
        submittedAt: def.status === "draft" ? null : new Date(`${d(def.month, def.day)}T17:00:00Z`),
      })
      .returning();
    const { amount: netAmount, taxAmount } = computeLineAmounts(def.amountCents, ctx.taxRateBp[def.taxKind], true);
    const [item] = await db
      .insert(expenseItem)
      .values({
        expenseClaimId: claim.id,
        description: def.description,
        date: d(def.month, def.day),
        accountId: ctx.accounts.get(def.accountCode)!,
        amount: def.amountCents,
        taxRateId: ctx.taxRateIds[def.taxKind],
        isMileage: !!def.mileage,
        // The product stores miles (×100); the demo measures 42.00 km ≈ 26.10 mi.
        distanceMiles: def.mileage ? Math.round(def.mileage.distanceKmX100 * 0.621371) : null,
        mileageRate: def.mileage ? Math.round(def.mileage.ratePerKmCents / 0.621371) : null,
        receiptFileKey: def.status === "draft" ? null : `demo/receipts/${claim.id}.pdf`,
      })
      .returning();
    bump(ctx, "expenseClaims");
    if (def.status === "submitted") refs.submittedExpense = claim.id;
    if (def.status === "paid" && def.payFrom) {
      const legs: Parameters<typeof postJournal>[1]["legs"] = [
        { code: def.accountCode, debit: netAmount, description: def.description },
      ];
      if (taxAmount > 0) legs.push({ code: "1500", debit: taxAmount, description: "Input VAT on receipted expense" });
      legs.push({ code: def.payFrom, credit: def.amountCents, description: "Reimbursed in cash" });
      const entryId = await postJournal(ctx, {
        date: d(def.month, def.day),
        description: `Expense claim paid — ${def.description}`,
        sourceType: "expense",
        sourceId: claim.id,
        legs,
      });
      void entryId;
      void item;
    }
  }

  // ── Inventory extras: variants, serials, lots, transfers, stock takes ──
  const variants: { itemCode: string; name: string; sku: string; options: Record<string, string>; qty: number }[] = [
    { itemCode: "STK-MERCH-TEE", name: "Small", sku: "TEE-S", options: { size: "S" }, qty: 14 },
    { itemCode: "STK-MERCH-TEE", name: "Medium", sku: "TEE-M", options: { size: "M" }, qty: 22 },
    { itemCode: "STK-MERCH-TEE", name: "Large", sku: "TEE-L", options: { size: "L" }, qty: 18 },
    { itemCode: "STK-MERCH-TEE", name: "Extra Large", sku: "TEE-XL", options: { size: "XL" }, qty: 10 },
    { itemCode: "BED-10MIX", name: "Lower bunk", sku: "10MIX-LOW", options: { bunk: "lower" }, qty: 5 },
    { itemCode: "BED-10MIX", name: "Upper bunk", sku: "10MIX-UP", options: { bunk: "upper" }, qty: 5 },
  ];
  for (const v of variants) {
    const item = ctx.items.get(v.itemCode);
    if (!item) continue;
    await db.insert(inventoryVariant).values({
      organizationId: ctx.orgId,
      inventoryItemId: item.id,
      name: v.name,
      sku: v.sku,
      options: v.options,
      quantityOnHand: v.qty,
      isActive: true,
    });
  }
  bump(ctx, "inventoryVariants", variants.length);

  const serials: { itemCode: string; serial: string; status: "available" | "sold" | "reserved" | "damaged" }[] = [
    { itemCode: "STK-GOPRO-RENT", serial: "MOCK-CAM-0001", status: "available" },
    { itemCode: "STK-GOPRO-RENT", serial: "MOCK-CAM-0002", status: "reserved" },
    { itemCode: "STK-GOPRO-RENT", serial: "MOCK-CAM-0003", status: "damaged" },
    { itemCode: "STK-SPEAKER-RENT", serial: "MOCK-SPK-0001", status: "available" },
    { itemCode: "STK-SPEAKER-RENT", serial: "MOCK-SPK-0002", status: "reserved" },
  ];
  for (const s of serials) {
    const item = ctx.items.get(s.itemCode);
    if (!item) continue;
    await db.insert(serialNumber).values({
      organizationId: ctx.orgId,
      inventoryItemId: item.id,
      serialNumber: s.serial,
      status: s.status,
      warehouseId: ctx.warehouses.get("WH-HOSTEL") ?? null,
    });
  }
  bump(ctx, "serialNumbers", serials.length);

  const lots: { itemCode: string; lot: string; qty: number; expiryDays: number }[] = [
    { itemCode: "STK-COFFEE-BEANS", lot: `ROAST-${m9.key}-A (MOCK)`, qty: 10, expiryDays: 75 },
    { itemCode: "STK-COFFEE-ROBUSTA", lot: `ROAST-${m9.key}-R (MOCK)`, qty: 7, expiryDays: 75 },
    { itemCode: "STK-MILK-FRESH", lot: "MILK-DEL (MOCK)", qty: 24, expiryDays: 5 },
    { itemCode: "STK-BEER-PILSEN-CASE", lot: "BEV-BATCH-77 (MOCK)", qty: 20, expiryDays: 180 },
    { itemCode: "STK-BEEF-CHUCK", lot: "MEAT-DEL (MOCK)", qty: 18, expiryDays: 21 },
    { itemCode: "STK-CHICKEN-WHOLE", lot: "CHX-DEL (MOCK)", qty: 25, expiryDays: 14 },
  ];
  for (const l of lots) {
    const item = ctx.items.get(l.itemCode);
    if (!item) continue;
    await db.insert(lotBatch).values({
      organizationId: ctx.orgId,
      inventoryItemId: item.id,
      lotNumber: l.lot,
      quantity: l.qty,
      availableQuantity: l.qty,
      warehouseId: ctx.warehouses.get("WH-KITCHEN") ?? null,
      manufacturingDate: addDays(ctx.anchorDate, -6),
      expiryDate: addDays(ctx.anchorDate, l.expiryDays),
    });
  }
  bump(ctx, "lotBatches", lots.length);

  // Completed transfer (bar → front desk) with the warehouse stock moved,
  // plus a draft transfer waiting to be actioned.
  const waterItem = ctx.items.get("STK-WATER-500-CASE")!;
  const [transfer] = await db
    .insert(inventoryTransfer)
    .values({
      organizationId: ctx.orgId,
      fromWarehouseId: ctx.warehouses.get("WH-BAR")!,
      toWarehouseId: ctx.warehouses.get("WH-HOSTEL")!,
      status: "completed",
      notes: "Front-desk water stock for late-night guest sales.",
      transferredBy: ctx.usersByKey.get("frontdesk") ?? ctx.ownerUserId,
      completedAt: new Date(`${d(m8, 16)}T10:00:00Z`),
    })
    .returning();
  await db.insert(inventoryTransferLine).values({
    transferId: transfer.id,
    inventoryItemId: waterItem.id,
    quantity: 4,
    receivedQuantity: 4,
  });
  for (const [wh, delta] of [
    ["WH-BAR", -4],
    ["WH-HOSTEL", 4],
  ] as const) {
    const warehouseId = ctx.warehouses.get(wh)!;
    const [existing] = await db
      .select()
      .from(warehouseStock)
      .where(eq(warehouseStock.inventoryItemId, waterItem.id));
    if (existing && existing.warehouseId === warehouseId) {
      await db.update(warehouseStock).set({ quantity: Math.max(0, existing.quantity + delta) }).where(eq(warehouseStock.id, existing.id));
    } else if (delta > 0) {
      await db.insert(warehouseStock).values({ organizationId: ctx.orgId, inventoryItemId: waterItem.id, warehouseId, quantity: delta }).onConflictDoNothing();
      // decrement the source row separately when the found row was the source
      if (existing) {
        await db.update(warehouseStock).set({ quantity: Math.max(0, existing.quantity - 4) }).where(eq(warehouseStock.id, existing.id));
      }
    }
  }
  const [draftTransfer] = await db
    .insert(inventoryTransfer)
    .values({
      organizationId: ctx.orgId,
      fromWarehouseId: ctx.warehouses.get("WH-HOSTEL")!,
      toWarehouseId: ctx.warehouses.get("WH-KITCHEN")!,
      status: "draft",
      notes: "Detergent for the kitchen pot-wash — action in the UI.",
    })
    .returning();
  await db.insert(inventoryTransferLine).values({
    transferId: draftTransfer.id,
    inventoryItemId: ctx.items.get("STK-DETERGENT-5KG")!.id,
    quantity: 2,
  });
  bump(ctx, "inventoryTransfers", 2);

  // Bar stock take: one case short, adjusted through the production helper.
  const beerItemRow = await db.query.inventoryItem.findFirst({
    where: eq(inventoryItem.id, ctx.items.get("STK-BEER-PILSEN-CASE")!.id),
  });
  let stockTakeEntryId: string | null = null;
  if (beerItemRow) {
    const result = await db.transaction(async (tx) =>
      createInventoryAdjustmentJournalEntry(
        { organizationId: ctx.orgId, userId: ctx.ownerUserId },
        { item: beerItemRow, qtyDelta: -1, reason: "Bar stock take — 1 case unaccounted (demo)", date: d(m8, 28) },
        tx
      )
    );
    stockTakeEntryId = result?.entryId ?? null;
    if (stockTakeEntryId) bump(ctx, "journalEntries");
  }
  const [take] = await db
    .insert(stockTake)
    .values({
      organizationId: ctx.orgId,
      warehouseId: ctx.warehouses.get("WH-BAR")!,
      name: "Monthly bar count (demo)",
      status: "completed",
      notes: "Monthly bar count. One Pilsen case short — adjusted (breakage/uncharged rounds, demo).",
      createdBy: ctx.ownerUserId,
      startedAt: new Date(`${d(m8, 28)}T21:00:00Z`),
      completedAt: new Date(`${d(m8, 28)}T22:00:00Z`),
    })
    .returning();
  if (beerItemRow) {
    const expected = beerItemRow.quantityOnHand + 1; // before the adjustment
    await db.insert(stockTakeLine).values({
      stockTakeId: take.id,
      inventoryItemId: beerItemRow.id,
      expectedQuantity: expected,
      countedQuantity: expected - 1,
      discrepancy: -1,
      adjusted: true,
      journalEntryId: stockTakeEntryId,
      valueAdjustment: -beerItemRow.averageCost,
    });
  }
  const [openTake] = await db
    .insert(stockTake)
    .values({
      organizationId: ctx.orgId,
      warehouseId: ctx.warehouses.get("WH-KITCHEN")!,
      name: "Kitchen month-end count (in progress)",
      status: "in_progress",
      startedAt: new Date(),
      notes: "Kitchen month-end count started — finish it from Inventory → Stock takes.",
      createdBy: ctx.ownerUserId,
    })
    .returning();
  bump(ctx, "stockTakes", 2);
  refs.openStockTake = openTake.id;

  // ── Recipes (BOMs) and assembly orders ───────────────────────────────────
  for (const bom of CAFE_MOTO_BOMS) {
    const assembly = ctx.items.get(bom.assemblyCode);
    if (!assembly) continue;
    const [bomRow] = await db
      .insert(billOfMaterials)
      .values({
        organizationId: ctx.orgId,
        assemblyItemId: assembly.id,
        name: bom.name,
        description: bom.description,
        laborCostCents: bom.laborCostCents,
        isActive: true,
      })
      .returning();
    await db.insert(bomComponent).values(
      bom.components.map((c) => ({
        bomId: bomRow.id,
        componentItemId: ctx.items.get(c.stockCode)!.id,
        quantity: String(c.quantity),
        wastagePercent: String(c.wastagePercent ?? 0),
      }))
    );
    await db.insert(assemblyOrder).values({
      organizationId: ctx.orgId,
      bomId: bomRow.id,
      quantity: 20,
      status: "completed",
      notes: "Demo batch prep (20 servings) — costs flow via the monthly consumption journal.",
      completedAt: new Date(`${d(m8, 21)}T12:00:00Z`),
    });
    await db.insert(assemblyOrder).values({
      organizationId: ctx.orgId,
      bomId: bomRow.id,
      quantity: 12,
      status: "draft",
      notes: "Planned prep for the weekend — complete it from Inventory → Assemblies.",
    });
    bump(ctx, "boms");
    bump(ctx, "assemblyOrders", 2);
  }

  // ── Price lists (rack rate + OTA net rates + long-stay) ─────────────────
  const lists = [
    { name: "Walk-In Rack Rates (PHP)", factor: 1, active: true },
    { name: "OTA Net Rates (PHP, ~15% below rack)", factor: 0.85, active: true },
    { name: "Long-Stay 7+ Nights (PHP)", factor: 0.9, active: true },
    { name: "2025 Rates (archived)", factor: 0.95, active: false },
  ];
  for (const list of lists) {
    const [pl] = await db
      .insert(priceList)
      .values({ organizationId: ctx.orgId, name: list.name, currencyCode: "PHP", isActive: list.active })
      .returning();
    for (const room of CAFE_MOTO_ROOMS) {
      const item = ctx.items.get(room.code);
      if (!item) continue;
      await db.insert(priceListItem).values({
        priceListId: pl.id,
        inventoryItemId: item.id,
        unitPrice: Math.round(room.priceCents * list.factor),
        minQuantity: list.name.includes("Long-Stay") ? 7 : 1,
      });
    }
    bump(ctx, "priceLists");
  }

  // ── CWIP: rooftop deck extension costs ──────────────────────────────────
  const cwipAsset = await db.query.fixedAsset.findFirst({
    where: eq(fixedAsset.organizationId, ctx.orgId),
    columns: { id: true, name: true, isCwip: true },
  });
  void cwipAsset;
  const cwipRows = await db.query.fixedAsset.findMany({
    where: eq(fixedAsset.organizationId, ctx.orgId),
    columns: { id: true, isCwip: true },
  });
  const cwip = cwipRows.find((r) => r.isCwip);
  if (cwip) {
    let total = 0;
    for (const cost of CAFE_MOTO_CWIP_COSTS) {
      const idx = ctx.months.length - 1 - cost.monthsAgo;
      const when = ctx.months[Math.max(0, idx)];
      const date = dateStr(when.year, when.month, 12);
      const entryId = await postJournal(ctx, {
        date,
        description: `Rooftop deck extension (CWIP) — ${cost.description}`,
        sourceType: "capital_expenditure",
        reference: "CWIP-DECK",
        legs: [
          { code: "1620", debit: cost.amountCents, description: "Capitalised to leasehold improvements (CWIP)" },
          { code: "1100", credit: cost.amountCents, description: "Paid to contractor/supplier by bank" },
        ],
      });
      await db.insert(cwipCost).values({
        fixedAssetId: cwip.id,
        description: cost.description,
        amount: cost.amountCents,
        date,
        journalEntryId: entryId,
      });
      total += cost.amountCents;
      bump(ctx, "cwipCosts");
    }
    await db.update(fixedAsset).set({ purchasePrice: total, netBookValue: total }).where(eq(fixedAsset.id, cwip.id));
  }
}

// ---------------------------------------------------------------------------
// Disposal of the old espresso machine (after its depreciation months)
// ---------------------------------------------------------------------------

async function disposeOldEspresso(ctx: CafeMotoCtx, assets: SeededAsset[]): Promise<void> {
  const seed = CAFE_MOTO_FIXED_ASSETS.find((a) => a.status === "disposed");
  const asset = assets.find((a) => a.name === seed?.name);
  if (!seed || !asset) return;
  const m4 = ctx.months[4];
  const disposalDate = dateStr(m4.year, m4.month, 16);
  // Depreciation was booked for months 0..3 (4 months) before disposal.
  const accumAtDisposal = seed.openingAccumulatedCents + asset.monthlyDepreciationCents * 4;
  const proceeds = P(12000);
  const nbv = seed.costCents - accumAtDisposal;
  const legs: Parameters<typeof postJournal>[1]["legs"] = [
    { code: "1000", debit: proceeds, description: "Cash proceeds — sold to a home barista" },
    { code: seed.accumulatedAccountCode, debit: accumAtDisposal, description: "Accumulated depreciation cleared" },
    { code: seed.assetAccountCode, credit: seed.costCents, description: "Asset cost removed" },
  ];
  if (nbv > proceeds) legs.push({ code: "5920", debit: nbv - proceeds, description: "Loss on disposal" });
  else if (proceeds > nbv) legs.push({ code: "4300", credit: proceeds - nbv, description: "Gain on disposal" });
  await postJournal(ctx, {
    date: disposalDate,
    description: `Disposal — ${seed.name}`,
    sourceType: "asset_disposal",
    reference: "DISP-ESPRESSO",
    legs,
  });
  await db
    .update(fixedAsset)
    .set({ status: "disposed", disposalDate, disposalAmount: proceeds, accumulatedDepreciation: accumAtDisposal, netBookValue: 0 })
    .where(eq(fixedAsset.id, asset.id));
}

// ---------------------------------------------------------------------------
// Orchestrator for the trading history
// ---------------------------------------------------------------------------

export async function seedCafeMotoOperations(
  ctx: CafeMotoCtx,
  assets: SeededAsset[],
  loansCreated: { id: string; rows: LoanRow[]; liabilityCode: string; name: string }[]
): Promise<OpsRefs> {
  const refs: OpsRefs = {};
  const special: { ridersEventInvoice?: CreatedInvoice; bevBillForDebitNote?: CreatedBill } = {};

  const loanRowsA = loansCreated.find((l) => l.liabilityCode === "2700")?.rows ?? [];
  const loanRowsB = loansCreated.find((l) => l.liabilityCode === "2500")?.rows ?? [];
  await openingBalances(ctx, assets, loanRowsA, loanRowsB);
  ctx.log("Opening balances posted");

  for (const month of ctx.months) {
    await monthlySales(ctx, month, refs, special);
    await monthlyPurchases(ctx, month, special, refs);
    await monthEndJournals(ctx, month, assets, loansCreated);
    if (month.index === 4) await disposeOldEspresso(ctx, assets);
    ctx.log(`Trading month posted: ${month.label}`);
  }

  // Insert monthly loan schedules' posted flags accurately (rows up to today).
  await vatSettlements(ctx);
  await quotes(ctx, refs, special);
  await procurementAndExpenses(ctx, refs, special);
  ctx.log("Quotes, procurement cycle, expenses and inventory extras posted");

  // A couple of manual journals in non-posted states for the journal screens.
  await postJournal(ctx, {
    date: ctx.anchorDate,
    description: "DRAFT — year-end accrual for 13th-month pay (to review)",
    sourceType: "manual",
    status: "draft",
    legs: [
      { code: "5100", debit: P(22400), description: "One month's 13th-month accrual (1/12 of annual basic payroll, demo)" },
      { code: "2310", credit: P(22400), description: "Accrued salaries payable" },
    ],
  });

  // Revaluation of the solar system (upward, to a revaluation surplus).
  const solar = assets.find((a) => a.name.includes("Solar"));
  if (solar) {
    const m6 = ctx.months[6];
    const revalEntryId = await postJournal(ctx, {
      date: dateStr(m6.year, m6.month, 20),
      description: "Revaluation — solar PV system (independent appraisal, demo)",
      sourceType: "revaluation",
      reference: "REVAL-SOLAR",
      legs: [
        { code: "1660", debit: P(40000), description: "Carrying amount uplift" },
        { code: "3200", credit: P(40000), description: "Revaluation surplus (equity)" },
      ],
    });
    const previousCarrying = Math.max(0, solar.costCents - solar.openingAccumulatedCents - solar.monthlyDepreciationCents * 6);
    await db.insert(assetRevaluation).values({
      fixedAssetId: solar.id,
      date: dateStr(m6.year, m6.month, 20),
      previousCarryingAmount: previousCarrying,
      revaluedAmount: previousCarrying + P(40000),
      changeAmount: P(40000),
      surplusAmount: P(40000),
      impairmentAmount: 0,
      isImpairment: false,
      notes: "Upward revaluation after an insurance re-appraisal (demo)",
      journalEntryId: revalEntryId,
    });
    await db
      .update(fixedAsset)
      .set({ revaluedAmount: previousCarrying + P(40000), revaluationSurplusBalance: P(40000) })
      .where(eq(fixedAsset.id, solar.id));
    bump(ctx, "assetRevaluations");
  }

  void monthRef;
  void shiftedMonthStart;
  return refs;
}

export { shiftedMonthStart };
