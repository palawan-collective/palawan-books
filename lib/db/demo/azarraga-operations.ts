/**
 * 100% Azarraga Glass demo â€” minimal trading history.
 * Creates opening balances, a few invoices, and month-end journals.
 */
import { eq } from "drizzle-orm";
import { db } from "../index";
import { chartAccount, quote } from "../schema";
import {
  addDays,
  bump,
  createDemoBill,
  createDemoInvoice,
  createDemoSalesReceipt,
  dateStr,
  postJournal,
  taxQuarter,
  type CafeMotoCtx,
  type CreatedInvoice,
  type MonthRef,
} from "./cafe-moto-lib";
import {
  AZARRAGA_SEASONAL,
  AZARRAGA_OPENING,
  AZARRAGA_MONTHLY,
  AZARRAGA_CWIP_COSTS,
  P,
  REVENUE,
  AZARRAGA_OPENING_INVENTORY_CENTS,
} from "./azarraga-data";

export interface OpsRefs {
  whitestoneInvoice?: CreatedInvoice;
  tagumpayInvoice?: CreatedInvoice;
  salesCents: number;
  vatCents: number;
}

// Helper for logging
function log(ctx: CafeMotoCtx, msg: string) {
  ctx.log(`[azarraga-operations] ${msg}`);
}

/** Opening balances journal */
async function openingBalances(ctx: CafeMotoCtx): Promise<void> {
  const m = (i: number) => ctx.months[i];

  // Calculate debits
  const cashPetty = AZARRAGA_OPENING.cashOnHandCents + AZARRAGA_OPENING.pettyCashCents;
  const bankCurrent = AZARRAGA_OPENING.bankCurrentCents;
  const bankSavings = AZARRAGA_OPENING.bankSavingsCents;
  const gcash = AZARRAGA_OPENING.gcashCents;
  const maya = AZARRAGA_OPENING.mayaCents;
  const inventory = AZARRAGA_OPENING_INVENTORY_CENTS;
  const shopFitOut = AZARRAGA_OPENING.shopFitOutCents;
  const prepaidRent = AZARRAGA_OPENING.monthlyRentCents * AZARRAGA_OPENING.prepaidRentMonths;
  const prepaidInsurance = AZARRAGA_OPENING.prepaidInsuranceCents;

  const totalDebits = cashPetty + bankCurrent + bankSavings + gcash + maya + inventory + shopFitOut + prepaidRent + prepaidInsurance;
  const totalCredits = AZARRAGA_OPENING.statutoryPayableCents + AZARRAGA_OPENING.withholdingCompPayableCents + AZARRAGA_OPENING.customerDepositsHeldCents + AZARRAGA_OPENING.ownerCapitalCents;
  const retained = totalDebits - totalCredits;

  const legs = [
    { code: "1000", debit: cashPetty, description: "Cash on hand and petty cash" },
    { code: "1100", debit: bankCurrent, description: "Bank current account" },
    { code: "1110", debit: bankSavings, description: "Bank savings account" },
    { code: "1120", debit: gcash, description: "GCash wallet" },
    { code: "1130", debit: maya, description: "Maya wallet" },
    { code: "1300", debit: inventory, description: "Opening inventory (shop stock + glass)" },
    { code: "1620", debit: shopFitOut, description: "Shop & warehouse fit-out" },
    { code: "1420", debit: prepaidRent, description: "Prepaid rent (2 months)" },
    { code: "1400", debit: prepaidInsurance, description: "Prepaid insurance (12-month policy)" },
    { code: "2240", credit: AZARRAGA_OPENING.statutoryPayableCents, description: "Statutory contributions payable (SSS/PhilHealth/Pag-IBIG)" },
    { code: "2215", credit: AZARRAGA_OPENING.withholdingCompPayableCents, description: "TRAIN withholding payable" },
    { code: "2410", credit: AZARRAGA_OPENING.customerDepositsHeldCents, description: "Customer deposits held" },
    { code: "3000", credit: AZARRAGA_OPENING.ownerCapitalCents, description: "Owner's capital" },
    { code: "3100", credit: retained, description: "Retained earnings (opening balance)" },
  ];

  await postJournal(ctx, {
    date: m(0).start,
    description: "Opening balances â€” Azarraga Glass & Aluminum",
    sourceType: "opening_balance",
    reference: "OPEN-" + m(0).key,
    legs,
  });

  log(ctx, "Opening balances posted");
}

/** Monthly sales */
async function monthlySales(ctx: CafeMotoCtx, month: MonthRef, refs: OpsRefs): Promise<OpsRefs> {
  const seasonal = AZARRAGA_SEASONAL[month.month] ?? 1;

  // Walk-in cash sales
  const walkInSales = Math.round(AZARRAGA_MONTHLY.walkInReceiptsCents * seasonal * (0.9 + ctx.rng() * 0.2));

  // Sales receipt for walk-in sales (VAT inclusive)
  if (walkInSales > 0) {
    await createDemoSalesReceipt(ctx, {
      date: month.start,
      contactKey: "walk-in",
      lines: [
        {
          description: "Walk-in sales â€” repairs, re-screening, small units",
          quantity: 1,
          unitPriceCents: walkInSales,
          accountCode: REVENUE.fabrication,
          tax: "vat",
        },
      ],
      tenders: [
        { bankKey: "bank-current", chartCode: "1100", shareBp: 4000 },
        { bankKey: "gcash", chartCode: "1120", shareBp: 3500 },
        { bankKey: "maya", chartCode: "1130", shareBp: 2500 },
      ],
    });

    const q = taxQuarter(ctx, month.start);
    q.outputVat += Math.round(walkInSales * 0.12);
  }

  // Whitestone BOA PO 6300000071 (July 2026) - Jalouplus windows
  if (month.key === "2026-07" && refs.whitestoneInvoice) {
    // Already created elsewhere
  }

  // Tagumpay PO 97043 (July 2026) - TARA HOSTEL shower enclosures
  if (month.key === "2026-07" && !refs.tagumpayInvoice) {
    // Gross prices from PO
    const grossLines = [
      { desc: "Frameless Shower Enclosure 8.89 mÂ² (swing + sliding)", grossCents: 5609000 },
      { desc: "Frameless Shower Enclosure 8.934 mÂ² (swing door)", grossCents: 5642000 },
      { desc: "Frameless Shower Enclosure 7.95 mÂ² (swing + sliding)", grossCents: 5045000 },
      { desc: "Frameless Shower Enclosure 8.97 mÂ² (swing door w/ 2 swing doors)", grossCents: 5667000 },
      { desc: "Frameless Shower Enclosure 11.25 mÂ² (swing + sliding)", grossCents: 7093000 },
    ];

    const inv = await createDemoInvoice(ctx, {
      contactKey: "cust-tagumpay",
      issueDate: dateStr(month.year, month.month, 24),
      dueInDays: 30,
      target: "sent",
      lines: [
        ...grossLines.map((l) => ({
          description: `${l.desc}`,
          quantity: 1,
          unitPriceCents: l.grossCents,
          accountCode: REVENUE.shower,
          tax: "vat" as const,
        })),
        {
          description: "Crating, shipping and delivery",
          quantity: 1,
          unitPriceCents: 17500000, // â‚±175,000 VAT-inclusive
          accountCode: REVENUE.delivery,
          tax: "vat" as const,
        },
        {
          description: "Purchase discounts",
          quantity: 1,
          unitPriceCents: -14800010, // -â‚±148,000.10 VAT-inclusive
          accountCode: REVENUE.otherIncome,
          tax: "vat" as const,
        },
      ],
      notes: "PO 97043 / MRS TCAT08090 â€” TARA HOSTEL EL NIDO, toilet partitions 3F",
      reference: "PO 97043",
    });
    refs.tagumpayInvoice = inv;

    // 50% deposit
    await createDemoInvoice(ctx, {
      contactKey: "cust-tagumpay",
      issueDate: month.start,
      dueInDays: 0,
      target: "draft",
      lines: [
        {
          description: "Down payment deposit (50%) â€” PO 97043",
          quantity: 1,
          unitPriceCents: Math.round(inv.total * 0.5),
          accountCode: "2410",
          tax: "vat" as const,
        },
      ],
      notes: "Deposits held - 50% of PO 97043 total",
      reference: "DEP-PO97043",
    });

    log(ctx, `Created Tagumpay invoice: PO 97043, total â‚±${(inv.total / 100).toLocaleString("en-PH")}`);
  }

  return refs;
}

/** Monthly purchases / supplier bills */
async function monthlyPurchases(ctx: CafeMotoCtx, month: MonthRef): Promise<void> {
  const anchorDay = month.index === ctx.months.length - 1 ? Number(ctx.anchorDate.slice(8, 10)) : 25;

  // Supplier bills
  const aluminiumBill = await createDemoBill(ctx, {
    contactKey: "alu-distributor",
    issueDate: dateStr(month.year, month.month, Math.min(5, anchorDay)),
    dueInDays: 30,
    target: "received",
    supplierInvoiceNumber: `SI-OP-${month.key}-001`,
    lines: [
      { description: "900 Series sliding frame extrusions (6m bars)", quantity: 20, unitPriceCents: 124000, accountCode: "5000", tax: "vat" },
    ],
  });

  const glassBill = await createDemoBill(ctx, {
    contactKey: "glass-plant",
    issueDate: dateStr(month.year, month.month, Math.min(8, anchorDay)),
    dueInDays: 15,
    target: "received",
    supplierInvoiceNumber: `GL-OP-${month.key}-001`,
    lines: [
      { description: "6mm tempered clear glass (sheets)", quantity: 50, unitPriceCents: 185000, accountCode: "5000", tax: "vat" },
    ],
  });

  // Pay bills
  await createDemoBill(ctx, {
    contactKey: "PALECO",
    issueDate: dateStr(month.year, month.month, Math.min(24, anchorDay)),
    dueInDays: 10,
    target: "received",
    supplierInvoiceNumber: `MOCK-KWH-${month.key}`,
    lines: [
      { description: `Electricity â€” ${month.label}`, quantity: 1, unitPriceCents: Math.round(AZARRAGA_MONTHLY.electricityCents * (0.9 + ctx.rng() * 0.2)), accountCode: "5210", tax: "vat" },
    ],
  });

  // Pay supplier bills
  if (aluminiumBill.id) {
    await createDemoBill(ctx, {
      contactKey: "fuel",
      issueDate: addDays(aluminiumBill.issueDate, 6),
      dueInDays: 0,
      target: "received",
      supplierInvoiceNumber: `FUEL-${month.key}`,
      lines: [{ description: "Delivery truck fuel", quantity: 1, unitPriceCents: 26000, accountCode: "5240", tax: "vat" }],
    });
  }

  // Update input VAT
  const q = taxQuarter(ctx, month.start);
  q.inputVat += 24000; // Approximate
}

/** Month-end journals */
async function monthEndJournals(ctx: CafeMotoCtx, month: MonthRef): Promise<void> {
  const end = month.index === ctx.months.length - 1 ? ctx.anchorDate : month.end;

  // CWIP progress on showroom extension
  const cwipAmount = AZARRAGA_CWIP_COSTS[month.index]?.amountCents ?? 0;
  if (cwipAmount > 0) {
    await postJournal(ctx, {
      date: end,
      description: `CWIP costs â€” showroom extension`,
      sourceType: "cwip",
      reference: `CWIP-${month.key}`,
      legs: [
        { code: "5070", debit: cwipAmount, description: "CWIP direct costs" },
        { code: "1620", credit: cwipAmount, description: "Showroom extension (under construction)" },
      ],
    });
  }
}

/** Quotes processing */
async function createQuotes(ctx: CafeMotoCtx): Promise<void> {
  await db.insert(quote).values({
    organizationId: ctx.orgId,
    contactId: ctx.contacts.get("cust-tagburos")!,
    quoteNumber: "QT-2026-001",
    issueDate: "2026-01-15",
    expiryDate: "2026-02-15",
    status: "draft",
    notes: "Tagburos Residence â€” 900 series windows and door package",
    subtotal: P(125000),
    taxTotal: P(12500),
    total: P(137500),
    currencyCode: "PHP",
    createdBy: ctx.ownerUserId,
  });

  await db.insert(quote).values({
    organizationId: ctx.orgId,
    contactId: ctx.contacts.get("cust-isaac")!,
    quoteNumber: "QT-2026-002",
    issueDate: "2026-02-10",
    expiryDate: "2026-03-10",
    status: "accepted",
    notes: "Isaac R. â€” Shower partition replacement",
    subtotal: P(7150),
    taxTotal: P(715),
    total: P(7865),
    currencyCode: "PHP",
    createdBy: ctx.ownerUserId,
  });
}

/** Main orchestrator */
export async function seedAzarragaOperations(ctx: CafeMotoCtx): Promise<OpsRefs> {
  const refs: OpsRefs = { salesCents: 0, vatCents: 0 };

  // Opening balances
  await openingBalances(ctx);

  // Create quotes
  await createQuotes(ctx);

  // Monthly trading
  for (const month of ctx.months) {
    await monthlySales(ctx, month, refs);
    await monthlyPurchases(ctx, month);
    await monthEndJournals(ctx, month);
  }

  return refs;
}
