/**
 * Philippine localization: chart of accounts + tax rates.
 *
 * Three things are being proven here, in the order they would bite a real user:
 *
 * 1. A PH org gets the PH chart of accounts — a hostel-shaped one, not the
 *    generic trading-company catalog — including the control accounts that
 *    `lib/api/journal-automation.ts` addresses by literal code (1500 input VAT,
 *    2200 output VAT, 2240 VAT suspense, 1300 inventory, 5000 COGS, 1250
 *    undeposited funds, 2410 customer deposits). Those codes are a contract: if
 *    the template drifts, journal automation silently creates a SECOND account
 *    with the same code on demand and the VAT return reads zero.
 *
 * 2. A PH org gets 12% VAT, and specifically NOT the British 20% that the old
 *    `REGIME_DEFAULT_COUNTRY` fallback handed out to any org whose taxRegime was
 *    "vat". That fallback never produced an error — it produced a plausible,
 *    wrong rate on every invoice.
 *
 * 3. An org whose country has no profile now resolves to NO profile instead of
 *    another country's rates. "No tax seeded yet" is visible and fixable;
 *    "wrong country's tax seeded" is not.
 *
 * The tests drive the same functions the organization POST route calls
 * (`seedDefaultAccounts`, `ensureTaxRatesSeeded`), so they cover the seeding fix
 * without booting a Next.js request.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { seedOrgWithContact, setupTestDb, teardownTestDb } from "../helpers/db";
import {
  appDb,
  closeAppDb,
  ensureTaxRatesSeeded,
  getAccountsForCountry,
  getTaxProfileByCountry,
  resolveProfileForOrg,
  seedDefaultAccounts,
  syncSystemAccounts,
} from "../helpers/app-db";

let pool: Pool;

before(async () => {
  pool = await setupTestDb();
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

/** Point an existing seeded org at a country, as onboarding would. */
async function setCountry(organizationId: string, countryCode: string | null) {
  await pool.query(
    `UPDATE "organization" SET "country_code" = $1 WHERE "id" = $2`,
    [countryCode, organizationId]
  );
}

async function accountsOf(organizationId: string) {
  return appDb.query.chartAccount.findMany({
    where: (a, { eq }) => eq(a.organizationId, organizationId),
    columns: { code: true, name: true, type: true, subType: true, isSystem: true },
  });
}

async function ratesOf(organizationId: string) {
  return appDb.query.taxRate.findMany({
    where: (t, { eq }) => eq(t.organizationId, organizationId),
    columns: { name: true, rate: true, type: true, kind: true, isDefault: true },
  });
}

test("the PH template is registered and selectable by country", () => {
  const ph = getAccountsForCountry("PH");
  const generic = getAccountsForCountry("ZZ");

  assert.ok(ph.length > 80, `PH template should be a full chart, got ${ph.length}`);
  assert.notEqual(ph, generic, "PH must not resolve to the generic template");
  assert.equal(
    new Set(ph.map((a) => a.code)).size,
    ph.length,
    "PH template must not contain duplicate codes"
  );

  // Unsupported countries still fall back to the generic catalog — that is the
  // documented behaviour of getAccountsForCountry, and it is fine: a chart of
  // accounts is editable, a wrong tax rate is not.
  assert.equal(generic, getAccountsForCountry("ZZ"));

  // Codes other dubbl modules create on demand with their own meaning. Lookup is
  // by code only, so occupying one of these silently re-routes that module's
  // postings into an unrelated account.
  const reserved = ["1270", "1510", "2230", "5010", "5020", "5050", "2160", "5130", "5510"];
  const taken = ph.filter((a) => reserved.includes(a.code)).map((a) => `${a.code} ${a.name}`);
  assert.deepEqual(taken, [], `PH template must leave reserved codes free, found: ${taken.join(", ")}`);
});

test("a newly created PH org is seeded with the PH chart of accounts", async () => {
  const { organizationId } = await seedOrgWithContact(pool, "ph-chart");
  await setCountry(organizationId, "PH");

  await seedDefaultAccounts(organizationId, "PHP", "PH");

  const accounts = await accountsOf(organizationId);
  const byCode = new Map(accounts.map((a) => [a.code, a]));

  // Hostel-shaped, i.e. demonstrably the PH template and not the generic one:
  // generic code 4000 is "Sales Revenue".
  assert.equal(byCode.get("4000")?.name, "Room Revenue");
  assert.equal(byCode.get("4020")?.name, "F&B Revenue – Restaurant");
  assert.equal(
    byCode.get("5600")?.name,
    "OTA / Channel Commissions",
    "OTA commission must be an expense line, never a revenue deduction"
  );

  // The control accounts journal-automation addresses by literal code.
  for (const [code, subType] of [
    ["1500", "input_vat"],
    ["2200", "output_vat"],
    ["1300", "current"],
    ["1250", "current"],
    ["2410", "current"],
    ["2240", "current"],
    ["5000", "cogs"],
  ] as const) {
    const account = byCode.get(code);
    assert.ok(account, `PH chart is missing control account ${code}`);
    assert.equal(account.subType, subType, `control account ${code} has wrong subType`);
  }

  // Every seeded account is a locked system category.
  assert.ok(
    accounts.every((a) => a.isSystem),
    "seeded accounts must be locked system categories"
  );

  // Idempotent: the same sync that runs on every accounts-list request must not
  // duplicate or re-add anything.
  const second = await syncSystemAccounts(organizationId, {
    currencyCode: "PHP",
    countryCode: "PH",
  });
  assert.equal(second.added, 0, "second sync must add nothing");
  assert.equal((await accountsOf(organizationId)).length, accounts.length);
});

test("a newly created PH org gets 12% VAT, not the GB 20%", async () => {
  const { organizationId } = await seedOrgWithContact(pool, "ph-tax");
  await setCountry(organizationId, "PH");

  const result = await ensureTaxRatesSeeded(organizationId, "PH");
  assert.ok(result, "a PH org must resolve a tax profile");
  assert.equal(result.country, "PH");
  assert.equal(result.regime, "vat");
  assert.equal(result.created.length, 4);

  const rates = await ratesOf(organizationId);
  const byName = new Map(rates.map((r) => [r.name, r]));

  const standard = byName.get("VAT 12%");
  assert.ok(standard, "the 12% VAT rate must exist");
  assert.equal(standard.rate, 1200, "rate is in basis points: 1200 = 12%");
  assert.equal(standard.kind, "standard");
  assert.equal(standard.isDefault, true, "12% VAT must become the org default");

  // Zero-rated and exempt are separate kinds, not two spellings of 0%: the
  // 2550Q reports them on different lines and only zero-rated preserves input
  // VAT recovery.
  assert.equal(byName.get("VAT Zero-Rated (0%)")?.kind, "zero_rated");
  assert.equal(byName.get("VAT Exempt")?.kind, "exempt");
  assert.equal(byName.get("No VAT")?.kind, "no_vat");

  assert.ok(
    !rates.some((r) => r.rate === 2000),
    "a PH org must never be seeded with British 20% VAT"
  );

  // Re-running is a no-op that reports why.
  const again = await ensureTaxRatesSeeded(organizationId, "PH");
  assert.ok(again);
  assert.equal(again.created.length, 0);
  assert.equal(again.skipped.length, 4);
  assert.equal((await ratesOf(organizationId)).length, 4);
});

test("a PH org resolves its profile from its stored country code", async () => {
  const { organizationId } = await seedOrgWithContact(pool, "ph-resolve");
  await setCountry(organizationId, "ph"); // lowercase on purpose

  const profile = await resolveProfileForOrg(organizationId);
  assert.equal(profile?.country, "PH", "resolution must be case-insensitive");
});

test("a country with no profile resolves to nothing, never another country's tax", async () => {
  const { organizationId } = await seedOrgWithContact(pool, "no-profile");
  await setCountry(organizationId, "ZZ");

  // This is the bug being closed. Before the fix, an org whose country had no
  // profile fell through taxRegime → GB and got 20% British VAT. Now:
  assert.equal(await resolveProfileForOrg(organizationId), null);
  assert.equal(await resolveProfileForOrg(organizationId, "ZZ"), null);
  assert.equal(getTaxProfileByCountry("ZZ"), null);

  const result = await ensureTaxRatesSeeded(organizationId, "ZZ");
  assert.equal(result, null, "no profile means no seeding, not a substitute profile");
  assert.deepEqual(await ratesOf(organizationId), [], "no tax rates may be invented");
});

test("an explicit country is authoritative over the org's stored country", async () => {
  const { organizationId } = await seedOrgWithContact(pool, "explicit-country");
  await setCountry(organizationId, "PH");

  // Asking for a country we have no profile for must not silently return PH.
  assert.equal(await resolveProfileForOrg(organizationId, "ZZ"), null);
  assert.equal((await resolveProfileForOrg(organizationId, "GB"))?.country, "GB");
});
