/**
 * The application's own database handle, aimed at the test database.
 *
 * The BIR modules under test import `db` from `@/lib/db`, which builds its
 * pg.Pool from `process.env.DATABASE_URL` **at module evaluation time**. If the
 * tests imported them directly, the pool would be constructed with
 * DATABASE_URL unset (`pnpm test` does not load `.env.local`) and pg would fall
 * back to its own defaults — localhost:5432, which on this machine is the
 * palawan-invoicing database. That is exactly the accident this file exists to
 * prevent.
 *
 * So: set the environment first, then import. The imports are dynamic and
 * awaited so the ordering is guaranteed rather than incidental — a static
 * `import`/`export ... from` would be hoisted and evaluated before the
 * assignment below.
 *
 * Object-storage settings are seeded here too, because `lib/api/backup-storage.ts`
 * reads them at module load as well. They mirror docker-compose.yml's MinIO
 * defaults and are overridable from `.env.local`.
 *
 * Consequences worth knowing:
 * - Tests exercise the real modules against the real schema, not a reimplementation.
 * - The app pool (max 10) and the helper pool from ./db are separate connections
 *   to the same database. That is intended: the helper owns schema lifecycle.
 * - Each test file runs in its own process (node --test), so the pool dies with it.
 */
import { readEnvLocal, resolveTestDatabaseUrl } from "./db";

process.env.DATABASE_URL = resolveTestDatabaseUrl();

const envFile = readEnvLocal();
process.env.S3_REGION ??= envFile.S3_REGION ?? "us-east-1";
process.env.S3_ENDPOINT ??= envFile.S3_ENDPOINT ?? "http://localhost:9000";
process.env.S3_ACCESS_KEY_ID ??= envFile.S3_ACCESS_KEY_ID ?? "minioadmin";
process.env.S3_SECRET_ACCESS_KEY ??= envFile.S3_SECRET_ACCESS_KEY ?? "minioadmin";
process.env.S3_BUCKET ??= envFile.S3_BUCKET ?? "dubbl";

const [
  dbModule,
  actorModule,
  sequenceModule,
  registerModule,
  rolesModule,
  plansModule,
  checkLimitModule,
  archiveExportModule,
  archiveRunModule,
  backupStorageModule,
  chartTemplatesModule,
  systemAccountsModule,
  defaultAccountsModule,
  taxProfilesModule,
  journalAutomationModule,
  taxCalculatorModule,
  invoicePaymentModule,
  cafeMotoModule,
  cafeMotoPeopleModule,
  cafeMotoLibModule,
  phPayrollAdapterModule,
  payrollPostingModule,
] = await Promise.all([
  import("../../lib/db"),
  import("../../lib/bir/audit/with-actor"),
  import("../../lib/bir/numbering/sequence"),
  import("../../lib/bir/numbering/register"),
  import("../../lib/bir/roles"),
  import("../../lib/plans"),
  import("../../lib/api/check-limit"),
  import("../../lib/bir/archive/export"),
  import("../../lib/bir/archive/run"),
  import("../../lib/api/backup-storage"),
  import("../../lib/db/chart-templates"),
  import("../../lib/db/system-accounts"),
  import("../../lib/db/default-accounts"),
  import("../../lib/api/tax-profiles"),
  import("../../lib/api/journal-automation"),
  import("../../lib/api/tax-calculator"),
  import("../../lib/api/invoice-payment"),
  import("../../lib/db/demo/cafe-moto"),
  import("../../lib/db/demo/cafe-moto-people"),
  import("../../lib/db/demo/cafe-moto-lib"),
  import("../../lib/api/ph-payroll-adapter"),
  import("../../lib/api/payroll-posting"),
]);

/** The application's drizzle instance, bound to the test database. */
export const appDb = dbModule.db;

export const { withActor, setBirActor, setBirVoidReason, actorFromRequest } = actorModule;
export const { getBirSequenceValue, formatBirInvoiceNumber, yearFromDocumentDate } =
  sequenceModule;
export const { issueBirNumber, findIssuedBirNumber } = registerModule;
export const {
  birRoleOf,
  birRoleAtLeast,
  requireBirRole,
  assertBirVoidAllowed,
  BIR_ARCHIVE_ROLE,
  BIR_ROLE_DESCRIPTIONS,
} = rolesModule;
export const { applyBirRetention, isBirTenant, BIR_AUDIT_LOG_DAYS } = plansModule;
export const { getOrgPlanLimits } = checkLimitModule;
export const { buildBirArchive, defaultArchiveYear } = archiveExportModule;
export const { runBirArchiveForOrg, birArchiveKeyPrefix } = archiveRunModule;
export const { uploadBackup, downloadBackup } = backupStorageModule;
export const { getAccountsForCountry } = chartTemplatesModule;
export const { syncSystemAccounts } = systemAccountsModule;
export const { seedDefaultAccounts } = defaultAccountsModule;
export const {
  listTaxProfiles,
  getTaxProfileByCountry,
  resolveProfileForOrg,
  applyTaxProfile,
  ensureTaxRatesSeeded,
} = taxProfilesModule;

/** Invoice posting, used to prove a tax-inclusive invoice's GL entry balances. */
export const { createInvoiceJournalEntry, splitGrossTax } = journalAutomationModule;

/** The same inclusive split the invoice route applies to each line. */
export const { calcTaxInclusive, computeLineAmounts } = taxCalculatorModule;

/**
 * Invoice payment posting — the one path every "money received" caller uses
 * (manual form, Stripe webhook, PH PSP webhooks).
 */
export const { recordInvoicePayment, InvoicePaymentError } = invoicePaymentModule;

/** 100% Cafe Moto demo seeder + its payroll/date helpers (tests/demo). */
export const { seedCafeMotoDemo } = cafeMotoModule;
export const { computeDemoPayroll } = cafeMotoPeopleModule;
export const { buildMonths } = cafeMotoLibModule;

/** PH payroll adapter + GL posting, bound to the test database. */
export const {
  computePhRunItems,
  computePhPayslipForEmployee,
  buildPhDayRecords,
  phCutoffForPeriod,
  toPhComputedItem,
} = phPayrollAdapterModule;
export const { postPayrollRun } = payrollPostingModule;

/**
 * Close the application pool.
 *
 * `lib/db/index.ts` keeps its pg.Pool module-private and exports no closer, so
 * without this the idle clients keep the test process alive until pg's
 * idleTimeoutMillis (60s) elapses — three test files, three minutes of nothing.
 * `$client` is drizzle's own handle on the pool; nothing in lib/db is modified.
 *
 * Call this last in `after()`, after the schema teardown: no later test in the
 * file may use the pool.
 */
export async function closeAppDb(): Promise<void> {
  await appDb.$client.end();
}
