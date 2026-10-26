import {
  pgTable,
  text,
  uuid,
  timestamp,
  integer,
  boolean,
  primaryKey,
  uniqueIndex,
  pgEnum,
  jsonb,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// Enums
export const memberRoleEnum = pgEnum("member_role", [
  "owner",
  "admin",
  "member",
]);

// How much of the bookkeeping surface the organization sees. "Simple" is the
// default because the typical Philippine MSME (sari-sari store, tour operator,
// small hostel) does not know debits from credits and only needs to record what
// came in and what went out. "Pro" is the full double-entry UI. The mode is a
// visual filter only — the journals posted are identical either way.
export const uiModeEnum = pgEnum("ui_mode", ["Pro", "Simple"]);

// NextAuth tables
export const users = pgTable("users", {
  id: uuid("id")
    .primaryKey()
    .defaultRandom(),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("email_verified", { mode: "date" }),
  image: text("image"),
  passwordHash: text("password_hash"),
  isSiteAdmin: boolean("is_site_admin").notNull().default(false),
  sessionRevokedAt: timestamp("session_revoked_at", { mode: "date" }),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

// Per-user TOTP (RFC 6238) two-factor authentication. Opt-in: a row exists
// once a user begins enrollment; `enabled` flips true only after the first
// successful code verification. `secret` is the base32 TOTP secret. `backupCodes`
// holds bcrypt-hashed single-use recovery codes (consumed by removal on use).
export const userTotp = pgTable("user_totp", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  secret: text("secret").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  backupCodes: jsonb("backup_codes").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id")
      .primaryKey()
      .defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (table) => [
    uniqueIndex("accounts_provider_idx").on(
      table.provider,
      table.providerAccountId
    ),
  ]
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.identifier, table.token] })]
);

// Custom Roles for fine-grained permissions
export const customRole = pgTable("custom_role", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

// Organization & Members
export const organization = pgTable("organization", {
  id: uuid("id")
    .primaryKey()
    .defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  country: text("country"),
  businessType: text("business_type"),
  defaultCurrency: text("default_currency").notNull().default("USD"),
  fiscalYearStartMonth: integer("fiscal_year_start_month")
    .notNull()
    .default(1),
  // Bookkeeping compliance fields
  countryCode: text("country_code"),
  taxId: text("tax_id"),
  businessRegistrationNumber: text("business_registration_number"),
  legalEntityType: text("legal_entity_type"),
  addressStreet: text("address_street"),
  // Barangay: the smallest Philippine administrative division. Required on a BIR
  // registered address and absent from every other country's address model, so
  // it is its own column rather than stuffed into `addressStreet`.
  addressBarangay: text("address_barangay"),
  addressCity: text("address_city"),
  addressState: text("address_state"),
  addressPostalCode: text("address_postal_code"),
  addressCountry: text("address_country"),
  contactPhone: text("contact_phone"),
  contactEmail: text("contact_email"),
  contactWebsite: text("contact_website"),
  defaultPaymentTerms: text("default_payment_terms"),
  industrySector: text("industry_sector"),
  // 'Simple' hides charts, ledgers and journals behind a three-button dashboard;
  // 'Pro' shows everything. Stored per organization, not per user, so the owner
  // and the bookkeeper see the same book.
  uiMode: uiModeEnum("ui_mode").notNull().default("Simple"),
  referralSource: text("referral_source"),
  onboardingCompletedAt: timestamp("onboarding_completed_at", { mode: "date" }), // null = show getting-started checklist
  billApprovalThreshold: integer("bill_approval_threshold"), // cents, null = no approval needed
  interestRate: integer("interest_rate"), // basis points, e.g. 500 = 5%
  interestMethod: text("interest_method"), // "simple" or "compound"
  interestGraceDays: integer("interest_grace_days").default(0),
  mileageRate: integer("mileage_rate").default(67), // cents per mile (IRS rate $0.67)
  peppolId: text("peppol_id"), // PEPPOL participant identifier
  peppolScheme: text("peppol_scheme"), // e.g. "0088" (EAN), "9925" (VAT)
  taxLookupEnabled: integer("tax_lookup_enabled").default(0), // 0 = disabled, 1 = enabled
  taxLookupProvider: text("tax_lookup_provider"), // "taxjar", "manual"
  // Year-end close target (plain uuid, no cross-schema FK to avoid an import
  // cycle with bookkeeping.ts; resolver validates it is an equity account).
  retainedEarningsAccountId: uuid("retained_earnings_account_id"),
  // VAT/GST scheme: 'accrual' (default) or 'cash' (recognise tax at payment).
  vatScheme: text("vat_scheme").notNull().default("accrual"),
  // Tax regime that drives the country tax profile: vat | gst | us_sales_tax | none.
  taxRegime: text("tax_regime"),
  // Duplicate supplier-invoice handling: 'off' | 'warn' | 'block' | 'hold'.
  duplicateBillStrategy: text("duplicate_bill_strategy").notNull().default("warn"),
  // BIR tenant flag. When true the organization is treated as a Philippine BIR
  // taxpayer: audit retention is not capped by the billing plan window, the
  // document register is authoritative, and the archive job targets it. Default
  // false so non-BIR organizations keep dubbl's normal behaviour.
  birEnabled: boolean("bir_enabled").notNull().default(false),
  // BIR seller identity. Every BIR book and return is headed by these, and they
  // are NOT the trading name: `name` is what we display, `registeredName` is
  // what the Certificate of Registration says, which is what an examiner checks.
  registeredName: text("registered_name"),
  // Taxpayer Identification Number, 9 digits stored unformatted
  // ("123456789"); printed as 123-456-789-<branchCode>.
  tin: text("tin"),
  // BIR branch code, 5 digits. "00000" is the head office; a separate branch
  // gets its own code and its own books.
  branchCode: text("branch_code").default("00000"),
  // Revenue District Office code (e.g. "075" for Palawan), used on filings.
  rdoCode: text("rdo_code"),
  // Whether the org is VAT-registered. Drives whether output VAT should exist at
  // all; a non-VAT (percentage-tax) taxpayer has none.
  //
  // Derived from `taxType` ('VAT' -> true). It is kept because non-BIR code and
  // older snapshots read it, but `taxType` is the source of truth and the
  // organization PATCH keeps the two in step.
  vatRegistered: boolean("vat_registered").notNull().default(false),
  // BIR taxpayer classification from the Certificate of Registration:
  // 'VAT' | 'Percentage' | 'Exempt'. Null means "not stated yet", which is not
  // the same as 'Exempt' — a taxpayer who never declared a classification has
  // not declared exemption.
  taxType: text("tax_type"),
  // PSIC code (Philippine Standard Industrial Classification), printed on the
  // 2303 and expected on BIR filings.
  psicCode: text("psic_code"),
  // Key of the uploaded BIR Form 2303 (Certificate of Registration) in object
  // storage. Not a public URL: the document is fetched through a signed link.
  // Presence alone does not unlock BIR documents — see `isBirVerified`.
  bir2303Url: text("bir_2303_url"),
  // Set when an admin has confirmed the uploaded 2303 matches the taxpayer
  // details on file. Until then the org may draft invoices but cannot finalize,
  // print, or run BIR reports (see lib/bir/compliance.ts).
  isBirVerified: boolean("is_bir_verified").notNull().default(false),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { mode: "date" }),
});

export const member = pgTable(
  "member",
  {
    id: uuid("id")
      .primaryKey()
      .defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: memberRoleEnum("role").notNull().default("member"),
    customRoleId: uuid("custom_role_id").references(() => customRole.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("member_org_user_idx").on(
      table.organizationId,
      table.userId
    ),
  ]
);

// Organization-level Teams
export const team = pgTable("team", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  color: text("color").notNull().default("#3b82f6"),
  defaultRoleId: uuid("default_role_id").references(() => customRole.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

export const teamMember = pgTable(
  "team_member",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("team_member_unique_idx").on(table.teamId, table.memberId),
  ]
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  accounts: many(accounts),
  sessions: many(sessions),
  members: many(member),
  totp: one(userTotp, { fields: [users.id], references: [userTotp.userId] }),
}));

export const userTotpRelations = relations(userTotp, ({ one }) => ({
  user: one(users, { fields: [userTotp.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const organizationRelations = relations(organization, ({ many }) => ({
  members: many(member),
  teams: many(team),
}));

export const memberRelations = relations(member, ({ one, many }) => ({
  organization: one(organization, {
    fields: [member.organizationId],
    references: [organization.id],
  }),
  user: one(users, { fields: [member.userId], references: [users.id] }),
  customRole: one(customRole, {
    fields: [member.customRoleId],
    references: [customRole.id],
  }),
  teamMemberships: many(teamMember),
}));

export const teamRelations = relations(team, ({ one, many }) => ({
  organization: one(organization, {
    fields: [team.organizationId],
    references: [organization.id],
  }),
  members: many(teamMember),
}));

export const teamMemberRelations = relations(teamMember, ({ one }) => ({
  team: one(team, { fields: [teamMember.teamId], references: [team.id] }),
  member: one(member, {
    fields: [teamMember.memberId],
    references: [member.id],
  }),
}));

export const customRoleRelations = relations(customRole, ({ one, many }) => ({
  organization: one(organization, {
    fields: [customRole.organizationId],
    references: [organization.id],
  }),
  members: many(member),
}));
