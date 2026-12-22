/**
 * 100% Azarraga Glass & Aluminum demo seeder.
 *
 * Builds a Philippine (BIR-ready) organization with Azarraga's business
 * identity and trading history, so every part of Palawan Books can be
 * exercised: sales, purchases, inventory, payroll, projects, CRM, banking,
 * tax/BIR reports, documents, approvals, roles and settings.
 *
 * The function is idempotent at the organization level: if the Azarraga
 * organization already exists, it returns immediately without duplicating
 * anything. Run it against a development/demo database ONLY — the login
 * password is published (see the data file).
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
  depreciationEntry,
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
  postJournal,
} from "./cafe-moto-lib";
import { seedAzarragaOperations } from "./azarraga-operations";
import { shiftedMonthStart } from "./cafe-moto-operations";

// Import Azarraga data (VAT_REGISTERED is exported)
import {
  AZARRAGA_FIXED_ASSETS,
  AZARRAGA_LOGIN,
  AZARRAGA_SLUG,
  AZARRAGA_STOCK,
  AZARRAGA_SUPPLIERS,
  AZARRAGA_CUSTOMERS,
  AZARRAGA_USERS,
  AZARRAGA_OPENING_INVENTORY_CENTS,
  AZARRAGA_ORG,
  AZARRAGA_PRODUCTS,
  AZARRAGA_SERVICES,
  AZARRAGA_ACCOUNT_NAMES,
  AZARRAGA_OPENING,
  AZARRAGA_MONTHLY,
  AZARRAGA_SEASONAL,
  AZARRAGA_BOMS,
  AZARRAGA_VAT_REGISTERED,
  P,
  REVENUE,
  validateAzarragaData,
} from "./azarraga-data";

export interface AzarragaSeedOptions {
  /** "Today" for the demo (YYYY-MM-DD). Defaults to today in Asia/Manila. */
  anchorDate?: string;
  /** Password for every demo login. Defaults to the client-requested one. */
  password?: string;
  log?: (msg: string) => void;
}

export interface AzarragaSeedResult {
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
    name: "Bookkeeper (Azarraga)",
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
    name: "Estimator / Sales",
    description: "Prepares quotations from takeoffs. Can create quotes and customers, not post journals.",
    permissions: [
      "view:data", "manage:contacts", "manage:invoices", "manage:credit-notes",
      "view:entries", "manage:items", "manage:inventory", "view:reports",
    ].filter((p) => ALL_PERMISSIONS.includes(p)),
  },
  {
    name: "Read-only",
    description: "Silent partner with view-only access, to test that mutating actions are refused.",
    permissions: ["view:data", "view:reports", "view:banking", "view:inventory"].filter((p) => ALL_PERMISSIONS.includes(p)),
  },
];

const COST_CENTERS = [
  { code: "ADMIN", name: "Administration & Overhead" },
  { code: "SALES", name: "Sales & Estimation" },
  { code: "FABRICATION", name: "Fabrication Shop" },
  { code: "INSTALLATION", name: "Installation & Site Crews" },
  { code: "LOGISTICS", name: "Delivery & Logistics" },
];

const WAREHOUSES = [
  { code: "WH-SHOP", name: "Shop Floor Warehouse", isDefault: true },
  { code: "WH-GLASS", name: "Glass Storage", isDefault: false },
];

export async function seedAzarragaDemo(options: AzarragaSeedOptions = {}): Promise<AzarragaSeedResult> {
  const log = options.log ?? ((m: string) => console.log(`  [azarraga demo] ${m}`));
  const dataIssues = validateAzarragaData();
  if (dataIssues.length) {
    throw new Error(`Azarraga dataset is inconsistent: ${dataIssues.map((i) => `${i.dataset}: ${i.message}`).join("; ")}`);
  }

  // Idempotency: one demo organization per database
  const existing = await db.query.organization.findFirst({ where: eq(organization.slug, AZARRAGA_SLUG) });
  if (existing) {
    const [jeCount] = await db.select({ n: count() }).from(journalEntry).where(eq(journalEntry.organizationId, existing.id));
    const owner = await db.query.users.findFirst({ where: eq(users.email, AZARRAGA_LOGIN.email) });
    log(`Already seeded (org ${existing.id}, ${jeCount?.n ?? 0} journal entries).`);
    return {
      organizationId: existing.id,
      ownerUserId: owner?.id ?? "",
      loginEmail: AZARRAGA_LOGIN.email,
      requestedUsername: AZARRAGA_LOGIN.requestedUsername,
      alreadySeeded: true,
      counts: { journalEntries: jeCount?.n ?? 0 },
      apiKeyPlain: null,
      portalLinks: [],
    };
  }

  const anchorDate = options.anchorDate ?? manilaToday();
  const password = options.password ?? AZARRAGA_LOGIN.password;
  const months = buildMonths(anchorDate, 10);
  const openingDate = months[0].start;
  log(`Building the 100% Azarraga Glass demo (window ${months[0].label} → ${months[months.length - 1].label}, "today" ${anchorDate})`);

  // Currencies (global reference data)
  for (const c of [
    { code: "PHP", name: "Philippine Peso", symbol: "₱", decimals: 2 },
    { code: "USD", name: "US Dollar", symbol: "$", decimals: 2 },
    { code: "EUR", name: "Euro", symbol: "€", decimals: 2 },
    { code: "SGD", name: "Singapore Dollar", symbol: "S$", decimals: 2 },
  ]) {
    await db.insert(currency).values(c).onConflictDoNothing();
  }

  // Users (one shared demo password)
  const passwordHash = await bcrypt.hash(password, 10);
  const usersByKey = new Map<string, string>();
  for (const u of AZARRAGA_USERS) {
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

  // Organization (client identity + MOCK BIR details)
  const vatRegistered = AZARRAGA_VAT_REGISTERED; // true by default
  const [org] = await db
    .insert(organization)
    .values({
      name: AZARRAGA_ORG.name,
      slug: AZARRAGA_SLUG,
      country: AZARRAGA_ORG.country,
      businessType: AZARRAGA_ORG.businessType,
      defaultCurrency: AZARRAGA_ORG.defaultCurrency,
      fiscalYearStartMonth: AZARRAGA_ORG.fiscalYearStartMonth,
      countryCode: AZARRAGA_ORG.countryCode,
      taxId: AZARRAGA_ORG.tin,
      registeredName: AZARRAGA_ORG.registeredName,
      tin: AZARRAGA_ORG.tin,
      branchCode: AZARRAGA_ORG.branchCode,
      rdoCode: AZARRAGA_ORG.rdoCode,
      psicCode: AZARRAGA_ORG.psicCode,
      taxType: AZARRAGA_ORG.taxType,
      vatRegistered,
      birEnabled: AZARRAGA_ORG.birEnabled,
      bir2303Url: AZARRAGA_ORG.bir2303Url,
      isBirVerified: AZARRAGA_ORG.isBirVerified,
      businessRegistrationNumber: AZARRAGA_ORG.businessRegistrationNumber,
      legalEntityType: AZARRAGA_ORG.legalEntityType,
      addressStreet: AZARRAGA_ORG.addressStreet,
      addressBarangay: AZARRAGA_ORG.addressBarangay,
      addressCity: AZARRAGA_ORG.addressCity,
      addressState: AZARRAGA_ORG.addressState,
      addressPostalCode: AZARRAGA_ORG.addressPostalCode,
      addressCountry: AZARRAGA_ORG.addressCountry,
      contactPhone: AZARRAGA_ORG.contactPhone,
      contactEmail: AZARRAGA_ORG.contactEmail,
      contactWebsite: AZARRAGA_ORG.contactWebsite,
      defaultPaymentTerms: AZARRAGA_ORG.defaultPaymentTerms,
      industrySector: AZARRAGA_ORG.industrySector,
      uiMode: AZARRAGA_ORG.uiMode,
      referralSource: "Demo build-out (internal)",
      onboardingCompletedAt: new Date(),
      billApprovalThreshold: P(100000),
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
    seatCount: AZARRAGA_USERS.length,
    billingInterval: "monthly",
    currentPeriodStart: new Date(`${months[0].start}T00:00:00Z`),
    currentPeriodEnd: new Date(Date.now() + 365 * 24 * 3600 * 1000),
    storagePlan: "growth",
    adminNotes: "DEMO organization (Azarraga Glass). Pro/manual so plan limits never block feature testing.",
  });

  // Roles first (member.customRoleId points at them)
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
  for (const u of AZARRAGA_USERS) {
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

  // Teams
  const teamDefs: { name: string; description: string; color: string; memberKeys: string[] }[] = [
    { name: "Fabrication", description: "Cutting, assembly, manufacturing", color: "#f59e0b", memberKeys: ["owner", "manager", "fabrication-lead", "fabricator-1", "fabricator-2", "welder", "glazier"] },
    { name: "Installation", description: "Site crews and delivery", color: "#10b981", memberKeys: ["manager", "install-lead", "installer-1", "installer-2", "driver"] },
    { name: "Finance", description: "Bookkeeping, tax filings", color: "#2563eb", memberKeys: ["owner", "bookkeeper"] },
    { name: "Management", description: "Owner + GM approvals and oversight", color: "#8b5cf6", memberKeys: ["owner", "manager"] },
  ];
  for (const t of teamDefs) {
    const [row] = await db.insert(team).values({ organizationId: orgId, name: t.name, description: t.description, color: t.color }).returning();
    for (const key of t.memberKeys) {
      const memberId = membersByKey.get(key);
      if (memberId) await db.insert(teamMember).values({ teamId: row.id, memberId }).onConflictDoNothing();
    }
  }

  // Philippine chart of accounts & VAT rates
  await seedDefaultAccounts(orgId, "PHP", "PH");
  await ensureTaxRatesSeeded(orgId, "PH");
  log("Organization created with the Philippine chart and PH tax rates");

  const ctx: CafeMotoCtx = {
    orgId,
    ownerUserId,
    anchorDate,
    months,
    openingDate,
    log,
    rng: mulberry32(100200),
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

  // Business-specific account overrides
  const extraAccounts: { code: string; name: string; type: "revenue" | "liability" | "equity"; subType: string; parentCode?: string }[] = [
    { code: REVENUE.delivery, name: "Crating, Delivery & Hauling", type: "revenue", subType: "operating", parentCode: "4020" },
    { code: "2600", name: "Credit Card Payable", type: "liability", subType: "current" },
    { code: "3200", name: "Revaluation Surplus", type: "equity", subType: "equity" },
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

  // Resolve PH tax rates
  const rates = await db.query.taxRate.findMany({ where: eq(taxRate.organizationId, orgId) });
  const byName = (frag: string) => rates.find((r) => r.name.toLowerCase().includes(frag));
  const vat = byName("vat") && rates.find((r) => r.rate === 1200);
  const zero = rates.find((r) => r.name.toLowerCase().includes("zero"));
  const exempt = rates.find((r) => r.name.toLowerCase().includes("exempt"));
  const noVat = rates.find((r) => r.name.toLowerCase().includes("no vat")) ?? rates.find((r) => r.rate === 0 && r.id !== zero?.id && r.id !== exempt?.id);
  if (!vat || !zero || !exempt || !noVat) throw new Error("Azarraga demo: PH tax rates were not seeded as expected");
  ctx.taxRateIds = { vat: vat.id, zero: zero.id, exempt: exempt.id, noVat: noVat.id };
  ctx.taxRateBp = { vat: vat.rate, zero: zero.rate, exempt: exempt.rate, noVat: noVat.rate };

  // Fiscal years
  const yearsTouched = new Set<number>(months.map((m) => m.year));
  yearsTouched.add(Math.max(...yearsTouched) + 1);
  for (const y of yearsTouched) {
    await ensureFiscalYear(ctx, y, y < Number(anchorDate.slice(0, 4)));
  }

  for (const cc of COST_CENTERS) {
    const [row] = await db.insert(costCenter).values({ organizationId: orgId, code: cc.code, name: cc.name }).returning();
    ctx.costCenters.set(cc.code, row.id);
  }

  // Exchange rates
  for (let i = 0; i < months.length; i++) {
    await db.insert(exchangeRate).values({
      organizationId: orgId,
      baseCurrency: "USD",
      targetCurrency: "PHP",
      rate: 56_300_000 + i * 60_000, // ₱56.30 → ₱56.84 over the window
      date: months[i].start,
    });
  }

  // Bank accounts
  const bankDefs = [
    { key: "bank-current", name: "BDO — Current Account (MOCK)", bank: "BDO Puerto Princesa (demo)", number: "****0100", type: "checking" as const, chart: "1100", color: "#2563eb" },
    { key: "bank-savings", name: "BDO — Savings / Reserve (MOCK)", bank: "BDO Puerto Princesa (demo)", number: "****0200", type: "savings" as const, chart: "1110", color: "#0ea5e9" },
    { key: "gcash", name: "GCash Wallet (business, MOCK number)", bank: "GCash", number: "0915 *** 3901", type: "other" as const, chart: "1120", color: "#22c55e" },
    { key: "maya", name: "Maya Wallet (MOCK)", bank: "Maya", number: "0906 *** 8923", type: "other" as const, chart: "1130", color: "#a855f7" },
    { key: "cash-drawer", name: "Cash Drawer — Shop Counter", bank: "On premises", number: "TILL-01", type: "cash" as const, chart: "1000", color: "#f59e0b" },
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

  // Contacts: suppliers
  for (const c of AZARRAGA_SUPPLIERS) {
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
          ? { billing: { city: c.city, country: "Philippines" } }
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

  // Contacts: customers
  for (const c of AZARRAGA_CUSTOMERS) {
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
          ? { billing: { city: c.city, country: "Philippines" } }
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

  // Warehouses
  for (const w of WAREHOUSES) {
    const [row] = await db.insert(warehouse).values({ organizationId: orgId, name: w.name, code: w.code, isDefault: w.isDefault }).returning();
    ctx.warehouses.set(w.code, row.id);
  }

  // Categories and sellable items (products + services)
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

  // Products
  for (const p of AZARRAGA_PRODUCTS) {
    const catId = await ensureCategory(p.category);
    const [row] = await db
      .insert(inventoryItem)
      .values({
        organizationId: orgId,
        code: p.code,
        name: p.name,
        description: p.description,
        category: p.category,
        categoryId: catId,
        sku: p.code,
        purchasePrice: p.costCents,
        salePrice: p.priceCents,
        averageCost: p.costCents,
        standardCost: p.costCents,
        unitOfMeasure: p.unit,
        costAccountId: ctx.accounts.get("5000") ?? null,
        revenueAccountId: ctx.accounts.get(p.revenueAccountCode) ?? null,
        inventoryAccountId: ctx.accounts.get("1300") ?? null,
        isActive: p.isActive !== false,
      })
      .returning();
    ctx.items.set(p.code, { id: row.id, code: p.code, purchasePrice: p.costCents, salePrice: p.priceCents });
    bump(ctx, "sellableItems");
  }

  // Services
  for (const s of AZARRAGA_SERVICES) {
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

  // Stock items with opening quantities
  for (const s of AZARRAGA_STOCK) {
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

  // Apply account name overrides
  for (const [code, name] of Object.entries(AZARRAGA_ACCOUNT_NAMES)) {
    const accountId = ctx.accounts.get(code);
    if (accountId) {
      await db.update(chartAccount).set({ name }).where(eq(chartAccount.id, accountId));
    }
  }

  // Apply opening inventory value override
  log(`Opening inventory computed: ₱${(AZARRAGA_OPENING_INVENTORY_CENTS / 100).toLocaleString("en-PH")}`);

  await db.insert(procurementSettings).values({
    organizationId: orgId,
    priceTolerancePercent: 200,
    qtyTolerancePercent: 0,
    requireGrnBeforeBill: false,
    blockOverBill: true,
  });

  // Fixed assets
  const categoryByName = new Map<string, string>();
  const assetIds: string[] = [];
  for (let i = 0; i < AZARRAGA_FIXED_ASSETS.length; i++) {
    const a = AZARRAGA_FIXED_ASSETS[i];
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
        status: a.isCwip ? "in_progress" : (a.status === "disposed" ? "disposed" : "active"),
      })
      .returning();
    assetIds.push(row.id);
    bump(ctx, "fixedAssets");
  }

  // BOMs - update descriptions
  for (const bom of AZARRAGA_BOMS) {
    const item = ctx.items.get(bom.assemblyCode);
    if (item) {
      await db.update(inventoryItem).set({ description: bom.name }).where(eq(inventoryItem.id, item.id));
    }
    bump(ctx, "boms");
  }

  // Trading history
  const refs = await seedAzarragaOperations(ctx);

  // Update asset register's carrying amounts (based on months in window)
  for (let i = 0; i < assetIds.length; i++) {
    const a = AZARRAGA_FIXED_ASSETS[i];
    const monthsDepreciated = a.status === "disposed" ? 4 : ctx.months.length - 1;
    const accum = a.openingAccumulatedCents + (a.costCents > 0 && !a.isCwip ? Math.round((a.costCents - a.residualCents) / a.lifeMonths) * monthsDepreciated : 0);
    await db
      .update(fixedAsset)
      .set({ accumulatedDepreciation: a.status === "disposed" ? undefined : accum, netBookValue: a.status === "disposed" ? 0 : Math.max(0, a.costCents - accum) })
      .where(eq(fixedAsset.id, assetIds[i]));
  }

  // Number sequences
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

  // Period lock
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

  // Demo API key
  const rawKey = `dk_live_${nanoid(32)}`;
  await db.insert(apiKey).values({
    organizationId: orgId,
    name: "Azarraga Glass demo key (generated by the seeder)",
    keyHash: createHash("sha256").update(rawKey).digest("hex"),
    keyPrefix: rawKey.slice(0, 12),
    expiresAt: new Date(Date.now() + 180 * 24 * 3600 * 1000),
    createdBy: ownerUserId,
  });
  ctx.apiKeyPlain = rawKey;

  log(`Done — 100% Azarraga Glass demo is ready. Sign in as ${AZARRAGA_LOGIN.email} (requested username "${AZARRAGA_LOGIN.requestedUsername}").`);
  void pad2;
  return {
    organizationId: orgId,
    ownerUserId,
    loginEmail: AZARRAGA_LOGIN.email,
    requestedUsername: AZARRAGA_LOGIN.requestedUsername,
    alreadySeeded: false,
    counts: ctx.counts,
    apiKeyPlain: ctx.apiKeyPlain,
    portalLinks: [],
  };
}