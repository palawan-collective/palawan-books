/**
 * 100% Cafe Moto Hostel Bar & Restaurant — complete demo seeder.
 *
 * Builds a Philippine (BIR-ready) organization with the client's real
 * business identity (see cafe-moto-data.ts) and ten months of trading
 * history, so every part of Palawan Books can be exercised: sales,
 * purchases, inventory, payroll, projects, CRM, banking, tax/BIR reports,
 * documents, approvals, roles and settings.
 *
 * The function is idempotent at the organization level: if the Cafe Moto
 * organization already exists, it returns immediately without duplicating
 * anything. Run it against a development/demo database ONLY — the login
 * password is published (see docs/CAFE_MOTO_DEMO.md).
 */
import bcrypt from "bcryptjs";
import { createHash } from "crypto";
import { nanoid } from "nanoid";
import { count, eq } from "drizzle-orm";
import { db } from "../index";
import {
  apiKey,
  assetCategory,
  bankAccount,
  chartAccount,
  contact,
  contactPerson,
  costCenter,
  currency,
  customRole,
  exchangeRate,
  fixedAsset,
  inventoryCategory,
  inventoryCostLayer,
  inventoryItem,
  inventoryItemSupplier,
  inventoryMovement,
  journalEntry,
  loan,
  loanSchedule,
  member,
  numberSequence,
  organization,
  periodLock,
  procurementSettings,
  subscription,
  taxRate,
  team,
  teamMember,
  users,
  warehouse,
  warehouseStock,
} from "../schema";
import { seedDefaultAccounts } from "../default-accounts";
import { ensureTaxRatesSeeded } from "@/lib/api/tax-profiles";
import { ALL_PERMISSIONS, PRESET_ROLES } from "@/lib/plans";
import {
  buildMonths,
  bump,
  dateStr,
  ensureFiscalYear,
  loadAccounts,
  manilaToday,
  mulberry32,
  pad2,
  type CafeMotoCtx,
} from "./cafe-moto-lib";
import { seedCafeMotoOperations, amortise, shiftedMonthStart, type SeededAsset } from "./cafe-moto-operations";
import { seedCafeMotoPeople } from "./cafe-moto-people";
import {
  CAFE_MOTO_FIXED_ASSETS,
  CAFE_MOTO_LOGIN,
  CAFE_MOTO_MENU,
  CAFE_MOTO_ORG,
  CAFE_MOTO_ROOMS,
  CAFE_MOTO_SERVICES,
  CAFE_MOTO_SLUG,
  CAFE_MOTO_STOCK,
  CAFE_MOTO_SUPPLIERS,
  CAFE_MOTO_CUSTOMERS,
  CAFE_MOTO_USERS,
  P,
  REVENUE,
  validateCafeMotoData,
} from "./cafe-moto-data";

export interface CafeMotoSeedOptions {
  /** "Today" for the demo (YYYY-MM-DD). Defaults to today in Asia/Manila. */
  anchorDate?: string;
  /** Password for every demo login. Defaults to the client-requested one. */
  password?: string;
  log?: (msg: string) => void;
}

export interface CafeMotoSeedResult {
  organizationId: string;
  ownerUserId: string;
  loginEmail: string;
  requestedUsername: string;
  alreadySeeded: boolean;
  counts: Record<string, number>;
  /** Plain-text demo API key (shown once, only on a fresh seed). */
  apiKeyPlain: string | null;
  portalLinks: { contact: string; token: string }[];
}

const CUSTOM_ROLES: { name: string; description: string; permissions: string[] }[] = [
  {
    name: "Bookkeeper (Cafe Moto)",
    description: "Day-to-day bookkeeping: entries, bills, banking, reports — no member/settings administration.",
    permissions: [
      "view:data", "create:entries", "edit:entries", "manage:entries", "post:entries",
      "manage:contacts", "manage:invoices", "manage:credit-notes", "manage:debit-notes",
      "manage:bills", "manage:payments", "manage:expenses", "manage:banking", "manage:bank-rules",
      "manage:purchases", "manage:reports", "manage:tax-rates", "manage:cost-centers",
      "view:audit-log", "manage:projects", "manage:timesheets", "manage:leave",
      "manage:time-tracking", "self-service:payroll", "view:payslips",
    ].filter((p) => ALL_PERMISSIONS.includes(p)),
  },
  {
    name: "Front Desk (Cafe Moto)",
    description: "Guest-facing: folios, receipts, quotes, contacts and own payslips/timesheets. No GL posting, no payroll.",
    permissions: [
      "view:data", "manage:contacts", "manage:invoices", "manage:credit-notes",
      "manage:payments", "manage:expenses", "manage:timesheets", "manage:leave",
      "self-service:payroll", "view:payslips", "manage:time-tracking",
    ].filter((p) => ALL_PERMISSIONS.includes(p)),
  },
];

const COST_CENTERS = [
  { code: "RESTAURANT", name: "Restaurant & Café" },
  { code: "BAR", name: "Bar" },
  { code: "COFFEE", name: "Coffee Bar" },
  { code: "KITCHEN", name: "Kitchen (production)" },
  { code: "HOSTEL", name: "Hostel & Front Office" },
  { code: "HOUSEKEEPING", name: "Housekeeping" },
  { code: "ADMIN", name: "Administration & Overhead" },
];

const WAREHOUSES = [
  { code: "WH-KITCHEN", name: "Main Kitchen Store", isDefault: true },
  { code: "WH-BAR", name: "Bar Stock Room", isDefault: false },
  { code: "WH-HOSTEL", name: "Housekeeping & Front-Desk Store", isDefault: false },
];

export async function seedCafeMotoDemo(options: CafeMotoSeedOptions = {}): Promise<CafeMotoSeedResult> {
  const log = options.log ?? ((m: string) => console.log(`  [cafe-moto demo] ${m}`));
  const dataIssues = validateCafeMotoData();
  if (dataIssues.length) {
    throw new Error(`Cafe Moto dataset is inconsistent: ${dataIssues.map((i) => `${i.dataset}: ${i.message}`).join("; ")}`);
  }

  // ── Idempotency: one demo organization per database ─────────────────────
  const existing = await db.query.organization.findFirst({ where: eq(organization.slug, CAFE_MOTO_SLUG) });
  if (existing) {
    const [je] = await db.select({ n: count() }).from(journalEntry).where(eq(journalEntry.organizationId, existing.id));
    const owner = await db.query.users.findFirst({ where: eq(users.email, CAFE_MOTO_LOGIN.email) });
    log(`Already seeded (org ${existing.id}); nothing duplicated.`);
    return {
      organizationId: existing.id,
      ownerUserId: owner?.id ?? "",
      loginEmail: CAFE_MOTO_LOGIN.email,
      requestedUsername: CAFE_MOTO_LOGIN.requestedUsername,
      alreadySeeded: true,
      counts: { journalEntries: je?.n ?? 0 },
      apiKeyPlain: null,
      portalLinks: [],
    };
  }

  const anchorDate = options.anchorDate ?? manilaToday();
  const password = options.password ?? CAFE_MOTO_LOGIN.password;
  const months = buildMonths(anchorDate, 10);
  const openingDate = months[0].start;
  log(`Building the 100% Cafe Moto demo (window ${months[0].label} → ${months[months.length - 1].label}, "today" ${anchorDate})`);

  // ── Currencies (global reference data) ──────────────────────────────────
  for (const c of [
    { code: "PHP", name: "Philippine Peso", symbol: "₱", decimals: 2 },
    { code: "USD", name: "US Dollar", symbol: "$", decimals: 2 },
    { code: "EUR", name: "Euro", symbol: "€", decimals: 2 },
    { code: "AUD", name: "Australian Dollar", symbol: "A$", decimals: 2 },
    { code: "JPY", name: "Japanese Yen", symbol: "¥", decimals: 0 },
    { code: "SGD", name: "Singapore Dollar", symbol: "S$", decimals: 2 },
  ]) {
    await db.insert(currency).values(c).onConflictDoNothing();
  }

  // ── Users (one shared demo password; see the guide's security note) ─────
  const passwordHash = await bcrypt.hash(password, 10);
  const usersByKey = new Map<string, string>();
  for (const u of CAFE_MOTO_USERS) {
    let user = await db.query.users.findFirst({ where: eq(users.email, u.email) });
    if (!user) {
      const [created] = await db
        .insert(users)
        .values({ name: u.name, email: u.email, emailVerified: new Date(), passwordHash, isSiteAdmin: !!u.isSiteAdmin })
        .returning();
      user = created;
    } else if (u.isSiteAdmin && !user.isSiteAdmin) {
      await db.update(users).set({ isSiteAdmin: true }).where(eq(users.id, user.id));
    }
    usersByKey.set(u.key, user.id);
  }
  const ownerUserId = usersByKey.get("owner")!;

  // ── Organization (client identity + MOCK BIR details, clearly labelled) ─
  const [org] = await db
    .insert(organization)
    .values({
      name: CAFE_MOTO_ORG.name,
      slug: CAFE_MOTO_SLUG,
      country: CAFE_MOTO_ORG.country,
      businessType: CAFE_MOTO_ORG.businessType,
      defaultCurrency: CAFE_MOTO_ORG.defaultCurrency,
      fiscalYearStartMonth: CAFE_MOTO_ORG.fiscalYearStartMonth,
      countryCode: CAFE_MOTO_ORG.countryCode,
      taxId: CAFE_MOTO_ORG.tin,
      registeredName: CAFE_MOTO_ORG.registeredName,
      tin: CAFE_MOTO_ORG.tin,
      branchCode: CAFE_MOTO_ORG.branchCode,
      rdoCode: CAFE_MOTO_ORG.rdoCode,
      psicCode: CAFE_MOTO_ORG.psicCode,
      taxType: CAFE_MOTO_ORG.taxType,
      vatRegistered: true,
      birEnabled: CAFE_MOTO_ORG.birEnabled,
      bir2303Url: CAFE_MOTO_ORG.bir2303Url,
      isBirVerified: CAFE_MOTO_ORG.isBirVerified,
      businessRegistrationNumber: CAFE_MOTO_ORG.businessRegistrationNumber,
      legalEntityType: CAFE_MOTO_ORG.legalEntityType,
      addressStreet: CAFE_MOTO_ORG.addressStreet,
      addressBarangay: CAFE_MOTO_ORG.addressBarangay,
      addressCity: CAFE_MOTO_ORG.addressCity,
      addressState: CAFE_MOTO_ORG.addressState,
      addressPostalCode: CAFE_MOTO_ORG.addressPostalCode,
      addressCountry: CAFE_MOTO_ORG.addressCountry,
      contactPhone: CAFE_MOTO_ORG.contactPhone,
      contactEmail: CAFE_MOTO_ORG.contactEmail,
      contactWebsite: CAFE_MOTO_ORG.contactWebsite,
      defaultPaymentTerms: CAFE_MOTO_ORG.defaultPaymentTerms,
      industrySector: CAFE_MOTO_ORG.industrySector,
      uiMode: CAFE_MOTO_ORG.uiMode,
      referralSource: "Demo build-out (internal)",
      onboardingCompletedAt: new Date(),
      billApprovalThreshold: P(20000),
      interestRate: 0,
      interestMethod: "simple",
      interestGraceDays: 3,
      mileageRate: P(12),
      taxLookupEnabled: 1,
      taxLookupProvider: "manual",
      vatScheme: "accrual",
      taxRegime: "vat",
      duplicateBillStrategy: "warn",
    })
    .returning();
  const orgId = org.id;

  await db.insert(subscription).values({
    organizationId: orgId,
    plan: "pro",
    status: "active",
    managedBy: "manual",
    seatCount: CAFE_MOTO_USERS.length,
    billingInterval: "monthly",
    currentPeriodStart: new Date(`${months[0].start}T00:00:00Z`),
    currentPeriodEnd: new Date(Date.now() + 365 * 24 * 3600 * 1000),
    storagePlan: "growth",
    adminNotes: "DEMO organization (100% Cafe Moto). Pro/manual so plan limits never block feature testing.",
  });

  // Roles first (member.customRoleId points at them).
  const roleIds = new Map<string, string>();
  for (const preset of PRESET_ROLES) {
    const [row] = await db
      .insert(customRole)
      .values({ organizationId: orgId, name: preset.name, description: preset.description, permissions: preset.permissions, isSystem: true })
      .returning();
    roleIds.set(preset.name, row.id);
  }
  for (const r of CUSTOM_ROLES) {
    const [row] = await db
      .insert(customRole)
      .values({ organizationId: orgId, name: r.name, description: r.description, permissions: r.permissions, isSystem: false })
      .returning();
    roleIds.set(r.name, row.id);
  }

  const membersByKey = new Map<string, string>();
  for (const u of CAFE_MOTO_USERS) {
    const [m] = await db
      .insert(member)
      .values({
        organizationId: orgId,
        userId: usersByKey.get(u.key)!,
        role: u.role,
        customRoleId: u.customRole ? roleIds.get(u.customRole) ?? null : null,
      })
      .returning();
    membersByKey.set(u.key, m.id);
  }

  // Teams (org-level groups; also handy for project assignments).
  const teamDefs: { name: string; description: string; color: string; memberKeys: string[] }[] = [
    { name: "Front Office", description: "Reception, reservations, guest folios", color: "#0ea5e9", memberKeys: ["frontdesk", "manager"] },
    { name: "Finance", description: "Bookkeeping, payroll, BIR filings", color: "#10b981", memberKeys: ["owner", "bookkeeper", "manager"] },
    { name: "Management", description: "Owner + GM approvals and oversight", color: "#f59e0b", memberKeys: ["owner", "manager"] },
  ];
  for (const t of teamDefs) {
    const [row] = await db
      .insert(team)
      .values({ organizationId: orgId, name: t.name, description: t.description, color: t.color })
      .returning();
    for (const key of t.memberKeys) {
      const memberId = membersByKey.get(key);
      if (memberId) await db.insert(teamMember).values({ teamId: row.id, memberId }).onConflictDoNothing();
    }
  }

  // ── Philippine chart of accounts & VAT rates (production seed paths) ────
  await seedDefaultAccounts(orgId, "PHP", "PH");
  await ensureTaxRatesSeeded(orgId, "PH");
  log("Organization created with the Philippine hostel/café chart and PH tax rates");

  const ctx: CafeMotoCtx = {
    orgId,
    ownerUserId,
    anchorDate,
    months,
    openingDate,
    log,
    rng: mulberry32(100100),
    usersByKey,
    membersByKey,
    accounts: new Map(),
    taxRateIds: { vat: "", zero: "", exempt: "", noVat: "" },
    taxRateBp: { vat: 1200, zero: 0, exempt: 0, noVat: 0 },
    contacts: new Map(),
    items: new Map(),
    warehouses: new Map(),
    bankAccounts: new Map(),
    costCenters: new Map(),
    fiscalYears: new Map(),
    counts: {},
    taxByQuarter: new Map(),
    seq: {},
    apiKeyPlain: null,
  };
  await loadAccounts(ctx);

  // A handful of business-specific accounts on top of the PH template.
  const extraAccounts = [
    { code: REVENUE.coffee, name: "F&B Revenue – Coffee Bar", type: "revenue" as const, subType: "operating", parentCode: "4020" },
    { code: "2600", name: "Credit Card Payable", type: "liability" as const, subType: "current" },
    { code: "3200", name: "Revaluation Surplus", type: "equity" as const, subType: "equity" },
  ];
  for (const a of extraAccounts) {
    if (ctx.accounts.has(a.code)) continue;
    const [row] = await db
      .insert(chartAccount)
      .values({
        organizationId: orgId,
        code: a.code,
        name: a.name,
        type: a.type,
        subType: a.subType,
        currencyCode: "PHP",
        parentId: a.parentCode ? ctx.accounts.get(a.parentCode) ?? null : null,
        isSystem: false,
      })
      .returning();
    ctx.accounts.set(a.code, row.id);
  }
  const retainedId = ctx.accounts.get("3100");
  if (retainedId) await db.update(organization).set({ retainedEarningsAccountId: retainedId }).where(eq(organization.id, orgId));

  // Resolve the PH tax rates seeded above (by name — stable per tax-profiles).
  const rates = await db.query.taxRate.findMany({ where: eq(taxRate.organizationId, orgId) });
  const byName = (frag: string) => rates.find((r) => r.name.toLowerCase().includes(frag));
  const vat = byName("vat") && rates.find((r) => r.rate === 1200);
  const zero = rates.find((r) => r.name.toLowerCase().includes("zero"));
  const exempt = rates.find((r) => r.name.toLowerCase().includes("exempt"));
  const noVat = rates.find((r) => r.name.toLowerCase().includes("no vat")) ?? rates.find((r) => r.rate === 0 && r.id !== zero?.id && r.id !== exempt?.id);
  if (!vat || !zero || !exempt || !noVat) throw new Error("Cafe Moto demo: PH tax rates were not seeded as expected");
  ctx.taxRateIds = { vat: vat.id, zero: zero.id, exempt: exempt.id, noVat: noVat.id };
  ctx.taxRateBp = { vat: vat.rate, zero: zero.rate, exempt: exempt.rate, noVat: noVat.rate };

  // Fiscal years for every calendar year the window touches (+ next year for budgets).
  const yearsTouched = new Set<number>(months.map((m) => m.year));
  yearsTouched.add(Math.max(...yearsTouched) + 1);
  for (const y of yearsTouched) {
    await ensureFiscalYear(ctx, y, y < Number(anchorDate.slice(0, 4)));
  }

  for (const cc of COST_CENTERS) {
    const [row] = await db.insert(costCenter).values({ organizationId: orgId, code: cc.code, name: cc.name }).returning();
    ctx.costCenters.set(cc.code, row.id);
  }

  // USD/PHP rates for the one foreign-currency invoice (monthly, mock BSP-ish).
  for (let i = 0; i < months.length; i++) {
    await db.insert(exchangeRate).values({
      organizationId: orgId,
      baseCurrency: "USD",
      targetCurrency: "PHP",
      rate: 56_300_000 + i * 60_000, // ₱56.30 → ₱56.84 over the window (×1e6)
      date: months[i].start,
    });
  }

  // ── Bank accounts ────────────────────────────────────────────────────────
  const bankDefs = [
    { key: "bank-current", name: "BDO — Current Account (MOCK)", bank: "BDO Puerto Princesa (demo)", number: "****0100", type: "checking" as const, chart: "1100", color: "#2563eb" },
    { key: "bank-savings", name: "BDO — Savings / Reserve (MOCK)", bank: "BDO Puerto Princesa (demo)", number: "****0200", type: "savings" as const, chart: "1110", color: "#0ea5e9" },
    { key: "gcash", name: "GCash Wallet (business, MOCK number)", bank: "GCash", number: "0915 *** 3901", type: "other" as const, chart: "1120", color: "#22c55e" },
    { key: "maya", name: "Maya Wallet (MOCK)", bank: "Maya", number: "0906 *** 8923", type: "other" as const, chart: "1130", color: "#a855f7" },
    { key: "cash-drawer", name: "Cash Drawer — Front Desk & Café Till", bank: "On premises", number: "TILL-01", type: "cash" as const, chart: "1000", color: "#f59e0b" },
    { key: "petty-cash", name: "Petty Cash Fund", bank: "Office", number: "PCF-01", type: "cash" as const, chart: "1010", color: "#eab308" },
    { key: "credit-card", name: "Business Credit Card (MOCK)", bank: "Demo Bank Card", number: "****4242", type: "credit_card" as const, chart: "2600", color: "#ef4444" },
  ];
  for (const b of bankDefs) {
    const [row] = await db
      .insert(bankAccount)
      .values({
        organizationId: orgId,
        accountName: b.name,
        accountNumber: b.number,
        bankName: b.bank,
        currencyCode: "PHP",
        countryCode: "PH",
        accountType: b.type,
        color: b.color,
        chartAccountId: ctx.accounts.get(b.chart) ?? null,
        lowBalanceThreshold: b.key === "bank-current" ? P(100000) : null,
      })
      .returning();
    ctx.bankAccounts.set(b.key, { id: row.id, chartCode: b.chart });
    bump(ctx, "bankAccounts");
  }

  // ── Contacts ─────────────────────────────────────────────────────────────
  for (const c of [...CAFE_MOTO_SUPPLIERS, ...CAFE_MOTO_CUSTOMERS]) {
    const [row] = await db
      .insert(contact)
      .values({
        organizationId: orgId,
        name: c.name,
        email: c.email,
        phone: c.phone ?? null,
        tin: c.tin ?? null,
        branchCode: "00000",
        type: c.type,
        paymentTermsDays: c.paymentTermsDays,
        addresses: c.city
          ? { billing: { city: c.city, country: c.currencyCode === "USD" ? "Thailand (mock)" : "Philippines" } }
          : null,
        notes: c.notes,
        currencyCode: c.currencyCode ?? "PHP",
        creditLimit: c.creditLimitCents ?? null,
        isTaxExempt: !!c.isTaxExempt,
        defaultRevenueAccountId: c.type !== "supplier" && c.defaultAccountCode?.startsWith("4") ? ctx.accounts.get(c.defaultAccountCode) ?? null : null,
        defaultExpenseAccountId: c.type !== "customer" && c.defaultAccountCode && !c.defaultAccountCode.startsWith("4") ? ctx.accounts.get(c.defaultAccountCode) ?? null : null,
        defaultTaxRateId: ctx.taxRateIds.vat,
      })
      .returning();
    ctx.contacts.set(c.key, row.id);
    if (c.people?.length) {
      await db.insert(contactPerson).values(
        c.people.map((p) => ({
          contactId: row.id,
          name: p.name,
          email: p.email,
          jobTitle: p.jobTitle,
          isPrimary: !!p.isPrimary,
          notes: "Demo contact person (mock).",
        }))
      );
    }
    bump(ctx, "contacts");
  }

  // ── Inventory: warehouses, categories, sellables, stock ─────────────────
  for (const w of WAREHOUSES) {
    const [row] = await db
      .insert(warehouse)
      .values({ organizationId: orgId, name: w.name, code: w.code, address: `${CAFE_MOTO_ORG.addressStreet}, ${CAFE_MOTO_ORG.addressCity}`, isDefault: w.isDefault })
      .returning();
    ctx.warehouses.set(w.code, row.id);
  }

  const categoryNames = new Map<string, string>();
  const ensureCategory = async (name: string): Promise<string> => {
    const hit = categoryNames.get(name);
    if (hit) return hit;
    const [row] = await db
      .insert(inventoryCategory)
      .values({ organizationId: orgId, name, color: "#b45309", description: `Demo category — ${name}` })
      .returning();
    categoryNames.set(name, row.id);
    return row.id;
  };

  // Sellable items first (menu, beds, services) — non-stock service items.
  for (const m of CAFE_MOTO_MENU) {
    const catId = await ensureCategory(`Menu — ${m.category}`);
    const [row] = await db
      .insert(inventoryItem)
      .values({
        organizationId: orgId,
        code: m.code,
        name: m.name,
        description: m.description,
        category: m.category,
        categoryId: catId,
        sku: m.code,
        purchasePrice: m.costCents,
        salePrice: m.priceCents,
        averageCost: m.costCents,
        standardCost: m.costCents,
        unitOfMeasure: "serving",
        costAccountId: ctx.accounts.get("5000") ?? null,
        revenueAccountId: ctx.accounts.get(m.revenueAccountCode) ?? null,
        inventoryAccountId: ctx.accounts.get("1300") ?? null,
        isActive: m.isActive !== false,
      })
      .returning();
    ctx.items.set(m.code, { id: row.id, code: m.code, purchasePrice: m.costCents, salePrice: m.priceCents });
    bump(ctx, "sellableItems");
  }
  for (const r of CAFE_MOTO_ROOMS) {
    const catId = await ensureCategory("Hostel Beds");
    const [row] = await db
      .insert(inventoryItem)
      .values({
        organizationId: orgId,
        code: r.code,
        name: r.name,
        description: `${r.amenities}. Brief rate range ${r.briefRange}/bed-night; demo rate ₱${(r.priceCents / 100).toLocaleString("en-PH")} (VAT-inclusive). Check-in 2–10 PM, check-out before 11 AM.`,
        category: "Hostel Beds",
        categoryId: catId,
        sku: r.code,
        purchasePrice: 0,
        salePrice: r.priceCents,
        unitOfMeasure: "bed-night",
        // quantityOnHand mirrors the beds physically available each night.
        quantityOnHand: r.beds * r.rooms,
        costAccountId: ctx.accounts.get("5030") ?? null,
        revenueAccountId: ctx.accounts.get(REVENUE.room) ?? null,
        inventoryAccountId: ctx.accounts.get("1300") ?? null,
      })
      .returning();
    ctx.items.set(r.code, { id: row.id, code: r.code, purchasePrice: 0, salePrice: r.priceCents });
    bump(ctx, "sellableItems");
  }
  for (const s of CAFE_MOTO_SERVICES) {
    const catId = await ensureCategory(s.category);
    const [row] = await db
      .insert(inventoryItem)
      .values({
        organizationId: orgId,
        code: s.code,
        name: s.name,
        description: s.description,
        category: s.category,
        categoryId: catId,
        sku: s.code,
        purchasePrice: s.costCents,
        salePrice: s.priceCents,
        averageCost: s.costCents,
        unitOfMeasure: s.unit,
        costAccountId: ctx.accounts.get("5070") ?? null,
        revenueAccountId: ctx.accounts.get(s.revenueAccountCode) ?? null,
        inventoryAccountId: ctx.accounts.get("1300") ?? null,
      })
      .returning();
    ctx.items.set(s.code, { id: row.id, code: s.code, purchasePrice: s.costCents, salePrice: s.priceCents });
    bump(ctx, "sellableItems");
  }

  // Stock items with opening quantities/values, warehouse stock, FIFO layers,
  // opening movements and preferred-supplier links.
  for (const s of CAFE_MOTO_STOCK) {
    const catId = await ensureCategory(s.category);
    const costCode = "5000";
    const [row] = await db
      .insert(inventoryItem)
      .values({
        organizationId: orgId,
        code: s.code,
        name: s.name,
        description: s.description,
        category: s.category,
        categoryId: catId,
        sku: s.code,
        purchasePrice: s.purchasePriceCents,
        salePrice: 0,
        costMethod: s.costMethod ?? "average",
        averageCost: s.purchasePriceCents,
        standardCost: s.purchasePriceCents,
        totalValue: s.purchasePriceCents * s.openingQty,
        unitOfMeasure: s.unit,
        costAccountId: ctx.accounts.get(costCode) ?? null,
        revenueAccountId: ctx.accounts.get("4020") ?? null,
        inventoryAccountId: ctx.accounts.get("1300") ?? null,
        quantityOnHand: s.openingQty,
        reorderPoint: s.reorderPoint,
        trackingMethod: s.tracking ?? "none",
        isActive: s.isActive !== false,
      })
      .returning();
    ctx.items.set(s.code, { id: row.id, code: s.code, purchasePrice: s.purchasePriceCents, salePrice: 0 });
    const warehouseId = ctx.warehouses.get(s.warehouseCode)!;
    await db.insert(warehouseStock).values({ organizationId: orgId, inventoryItemId: row.id, warehouseId, quantity: s.openingQty });
    const [movement] = await db
      .insert(inventoryMovement)
      .values({
        organizationId: orgId,
        inventoryItemId: row.id,
        warehouseId,
        type: "initial",
        quantity: s.openingQty,
        previousQuantity: 0,
        newQuantity: s.openingQty,
        unitCost: s.purchasePriceCents,
        value: s.purchasePriceCents * s.openingQty,
        reason: "Opening stock — demo stock count",
        createdBy: ownerUserId,
      })
      .returning();
    if (s.costMethod === "fifo") {
      await db.insert(inventoryCostLayer).values({
        organizationId: orgId,
        inventoryItemId: row.id,
        warehouseId,
        originalQuantity: s.openingQty,
        remainingQuantity: s.openingQty,
        unitCost: s.purchasePriceCents,
        sourceMovementId: movement.id,
        receivedAt: new Date(`${openingDate}T08:00:00Z`),
      });
    }
    const supplierId = ctx.contacts.get(s.supplierKey);
    if (supplierId) {
      await db.insert(inventoryItemSupplier).values({
        organizationId: orgId,
        inventoryItemId: row.id,
        contactId: supplierId,
        supplierCode: s.code,
        leadTimeDays: 2,
        purchasePrice: s.purchasePriceCents,
        isPreferred: true,
      });
    }
    bump(ctx, "stockItems");
  }
  log(`Inventory loaded: ${ctx.counts.sellableItems ?? 0} sellable items, ${ctx.counts.stockItems ?? 0} stock items, 3 warehouses`);

  await db.insert(procurementSettings).values({
    organizationId: orgId,
    priceTolerancePercent: 200,
    qtyTolerancePercent: 0,
    requireGrnBeforeBill: false,
    blockOverBill: true,
  });

  // ── Fixed assets (register; GL balances arrive via the opening journal) ─
  const categoryByName = new Map<string, string>();
  const assets: SeededAsset[] = [];
  for (let i = 0; i < CAFE_MOTO_FIXED_ASSETS.length; i++) {
    const a = CAFE_MOTO_FIXED_ASSETS[i];
    let catId = categoryByName.get(a.category);
    if (!catId) {
      const [row] = await db
        .insert(assetCategory)
        .values({
          organizationId: orgId,
          name: a.category,
          defaultDepreciationMethod: "straight_line",
          defaultConvention: "full_month",
          defaultUsefulLifeMonths: a.lifeMonths,
          assetAccountId: ctx.accounts.get(a.assetAccountCode) ?? null,
          depreciationAccountId: ctx.accounts.get(a.depreciationAccountCode) ?? null,
          accumulatedDepAccountId: ctx.accounts.get(a.accumulatedAccountCode) ?? null,
          cwipAccountId: ctx.accounts.get("1620") ?? null,
        })
        .returning();
      catId = row.id;
      categoryByName.set(a.category, catId);
    }
    const purchase = shiftedMonthStart(openingDate, -a.purchasedMonthsAgo);
    const monthlyDep = a.costCents > 0 && !a.isCwip ? Math.round((a.costCents - a.residualCents) / a.lifeMonths) : 0;
    const [row] = await db
      .insert(fixedAsset)
      .values({
        organizationId: orgId,
        name: a.name,
        description: "Demo opening asset (mock register)",
        assetNumber: `FA-${String(i + 1).padStart(3, "0")}`,
        categoryId: catId,
        purchaseDate: dateStr(Number(purchase.slice(0, 4)), Number(purchase.slice(5, 7)), 15),
        inServiceDate: dateStr(Number(purchase.slice(0, 4)), Number(purchase.slice(5, 7)), 15),
        purchasePrice: a.costCents,
        residualValue: a.residualCents,
        usefulLifeMonths: a.lifeMonths,
        depreciationMethod: a.method,
        convention: "full_month",
        accumulatedDepreciation: a.openingAccumulatedCents,
        netBookValue: Math.max(0, a.costCents - a.openingAccumulatedCents),
        assetAccountId: ctx.accounts.get(a.assetAccountCode) ?? null,
        depreciationAccountId: ctx.accounts.get(a.depreciationAccountCode) ?? null,
        accumulatedDepAccountId: ctx.accounts.get(a.accumulatedAccountCode) ?? null,
        isCwip: !!a.isCwip,
        cwipAccountId: a.isCwip ? ctx.accounts.get("1620") ?? null : null,
        revaluationReserveAccountId: a.assetAccountCode === "1660" ? ctx.accounts.get("3200") ?? null : null,
        status: a.status === "disposed" ? "active" : a.status ?? "active", // sold mid-window; ops flips it
      })
      .returning();
    assets.push({
      id: row.id,
      name: a.name,
      assetAccountCode: a.assetAccountCode,
      depreciationAccountCode: a.depreciationAccountCode,
      accumulatedAccountCode: a.accumulatedAccountCode,
      monthlyDepreciationCents: monthlyDep,
      openingAccumulatedCents: a.openingAccumulatedCents,
      costCents: a.costCents,
      status: a.status ?? "active",
    });
    bump(ctx, "fixedAssets");
  }

  // ── Loans (registers + full schedules; opening GL balances from the rows) ─
  const loanDefs = [
    {
      name: "Renovation & Equipment Loan (MOCK bank loan)",
      principal: P(2400000),
      rateBp: 750,
      term: 60,
      start: shiftedMonthStart(openingDate, -13),
      liability: "2700",
    },
    {
      name: "Working Capital Loan — Short Term (MOCK)",
      principal: P(300000),
      rateBp: 1200,
      term: 12,
      start: shiftedMonthStart(openingDate, -8),
      liability: "2500",
    },
  ];
  const loansCreated: { id: string; rows: ReturnType<typeof amortise>; liabilityCode: string; name: string }[] = [];
  for (const def of loanDefs) {
    const rows = amortise(def.principal, def.rateBp, def.term, def.start);
    const [loanRow] = await db
      .insert(loan)
      .values({
        organizationId: orgId,
        name: def.name,
        bankAccountId: ctx.bankAccounts.get("bank-current")?.id ?? null,
        principalAmount: def.principal,
        interestRate: def.rateBp,
        termMonths: def.term,
        startDate: def.start,
        monthlyPayment: rows[0]?.payment ?? 0,
        status: "active",
        principalAccountId: ctx.accounts.get(def.liability) ?? null,
        interestAccountId: ctx.accounts.get("5910") ?? null,
      })
      .returning();
    await db.insert(loanSchedule).values(
      rows.map((r) => ({
        loanId: loanRow.id,
        periodNumber: r.period,
        date: r.date,
        principalAmount: r.principal,
        interestAmount: r.interest,
        totalPayment: r.payment,
        remainingBalance: r.remaining,
        posted: r.date < openingDate,
        sortOrder: r.period,
      }))
    );
    loansCreated.push({ id: loanRow.id, rows, liabilityCode: def.liability, name: def.name });
    bump(ctx, "loans");
  }

  // ── Trading history, then people/projects/back-office ──────────────────
  const refs = await seedCafeMotoOperations(ctx, assets, loansCreated);
  const { portalLinks } = await seedCafeMotoPeople(ctx, refs);

  // Keep the asset register's carrying amounts in step with the books.
  for (const a of assets) {
    const monthsDepreciated = a.status === "disposed" ? 4 : ctx.months.length - 1;
    const accum = a.openingAccumulatedCents + a.monthlyDepreciationCents * monthsDepreciated;
    await db
      .update(fixedAsset)
      .set({ accumulatedDepreciation: a.status === "disposed" ? undefined : accum, netBookValue: a.status === "disposed" ? 0 : Math.max(0, a.costCents - accum) })
      .where(eq(fixedAsset.id, a.id));
  }
  // Short-term loan ends inside the window → mark paid off.
  for (const l of loansCreated) {
    const last = l.rows[l.rows.length - 1];
    if (last && last.date <= anchorDate) {
      await db.update(loan).set({ status: "paid_off" }).where(eq(loan.id, l.id));
    }
  }

  // ── Number sequences: leave them where the demo documents ended ─────────
  const seqKinds: [string, string][] = [
    ["invoice", "INV"],
    ["bill", "BILL"],
    ["quote", "QT"],
    ["credit_note", "CN"],
    ["debit_note", "DN"],
    ["payment", "PAY"],
    ["purchase_order", "PO"],
    ["sales_receipt", "SR"],
    ["requisition", "PR"],
    ["goods_receipt", "GRN"],
    ["customer_credit", "CRED"],
  ];
  for (const [kind, prefix] of seqKinds) {
    await db
      .insert(numberSequence)
      .values({ organizationId: orgId, entityType: kind, prefix, lastNumber: ctx.seq[kind] ?? 0 })
      .onConflictDoNothing();
  }

  // ── Period lock: everything up to the end of the first two months ───────
  // Set LAST (after all backdated posting) and deliberately inside the demo
  // window so the tester can prove backdating is refused, then move the lock.
  const lockMonth = ctx.months[1];
  const advisorLockMonth = ctx.months[0];
  await db.insert(periodLock).values({
    organizationId: orgId,
    lockDate: lockMonth.end,
    advisorLockDate: advisorLockMonth.end,
    lockedBy: usersByKey.get("accountant") ?? ownerUserId,
    reason: `Quarter reviewed by the external accountant (demo lock — move it in Settings → Accounting).`,
  });
  bump(ctx, "periodLocks");

  // ── A working demo API key (printed once; only the hash is stored) ──────
  const rawKey = `dk_live_${nanoid(32)}`;
  await db.insert(apiKey).values({
    organizationId: orgId,
    name: "Cafe Moto demo key (generated by the seeder)",
    keyHash: createHash("sha256").update(rawKey).digest("hex"),
    keyPrefix: rawKey.slice(0, 12),
    expiresAt: new Date(Date.now() + 180 * 24 * 3600 * 1000),
    createdBy: ownerUserId,
  });
  ctx.apiKeyPlain = rawKey;

  log(`Done — 100% Cafe Moto demo is ready. Sign in as ${CAFE_MOTO_LOGIN.email} (requested username "${CAFE_MOTO_LOGIN.requestedUsername}").`);
  void pad2;
  return {
    organizationId: orgId,
    ownerUserId,
    loginEmail: CAFE_MOTO_LOGIN.email,
    requestedUsername: CAFE_MOTO_LOGIN.requestedUsername,
    alreadySeeded: false,
    counts: ctx.counts,
    apiKeyPlain: ctx.apiKeyPlain,
    portalLinks,
  };
}
