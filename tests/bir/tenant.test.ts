/**
 * BIR tenant retention override.
 *
 * A BIR taxpayer must be able to produce ten years of books, so the billing
 * plan's audit-log window (30 days free / 365 days pro) must not clamp them.
 *
 * Two layers are tested:
 *   - the pure policy (applyBirRetention / isBirTenant), and
 *   - the wiring (getOrgPlanLimits actually consults organization.bir_enabled).
 *
 * The wiring test sets STRIPE_SECRET_KEY for the duration, because without it
 * getEffectiveLimits() returns the self-hosted branch where auditLogDays is
 * Infinity for EVERY organization — which would make the assertion pass without
 * the override doing anything. With a Stripe key present, the free plan really
 * is 30 days, so the difference is observable.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { seedOrgWithContact, setupTestDb, teardownTestDb } from "../helpers/db";
import {
  applyBirRetention,
  BIR_AUDIT_LOG_DAYS,
  closeAppDb,
  getOrgPlanLimits,
  isBirTenant,
} from "../helpers/app-db";

let pool: Pool;

before(async () => {
  pool = await setupTestDb();
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

test("applyBirRetention raises the window only for BIR tenants", () => {
  const free = { auditLogDays: 30, storageMb: 100 };
  const pro = { auditLogDays: 365, storageMb: 5120 };

  assert.equal(applyBirRetention(free, false).auditLogDays, 30, "non-BIR is untouched");
  assert.equal(applyBirRetention(pro, false).auditLogDays, 365, "non-BIR is untouched");

  assert.equal(applyBirRetention(free, true).auditLogDays, BIR_AUDIT_LOG_DAYS);
  assert.equal(applyBirRetention(pro, true).auditLogDays, BIR_AUDIT_LOG_DAYS);

  // A BIR tenant's other limits are NOT changed — this is a retention rule, not
  // a licence bypass.
  assert.equal(applyBirRetention(free, true).storageMb, 100);

  // The input is not mutated.
  assert.equal(free.auditLogDays, 30);
});

test("isBirTenant honours the org flag, then the deployment fallback", () => {
  const original = process.env.IS_BIR_TENANT;
  try {
    delete process.env.IS_BIR_TENANT;
    assert.equal(isBirTenant(true), true, "org flag is authoritative");
    assert.equal(isBirTenant(false), false);
    assert.equal(isBirTenant(null), false);
    assert.equal(isBirTenant(undefined), false);

    process.env.IS_BIR_TENANT = "true";
    assert.equal(isBirTenant(false), true, "deployment fallback applies when no org flag");
    assert.equal(isBirTenant(undefined), true);

    process.env.IS_BIR_TENANT = "yes";
    assert.equal(isBirTenant(false), false, "only the exact value 'true' counts");
  } finally {
    if (original === undefined) delete process.env.IS_BIR_TENANT;
    else process.env.IS_BIR_TENANT = original;
  }
});

test("getOrgPlanLimits lifts the audit window for a BIR-enabled organization", async () => {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  // Enable the plan-based branch: otherwise every org is unlimited anyway.
  process.env.STRIPE_SECRET_KEY = "sk_test_bir_tenant_test";

  try {
    const plain = await seedOrgWithContact(pool, "tenant-plain");
    const bir = await seedOrgWithContact(pool, "tenant-bir");
    await pool.query(`UPDATE "organization" SET "bir_enabled" = true WHERE "id" = $1`, [
      bir.organizationId,
    ]);

    const plainLimits = await getOrgPlanLimits(plain.organizationId);
    const birLimits = await getOrgPlanLimits(bir.organizationId);

    // No subscription row exists (drizzle returns undefined), so the free plan
    // applies: 30 days.
    assert.ok(!plainLimits.sub, "expected no subscription row for a fresh organization");
    assert.equal(
      plainLimits.limits.auditLogDays,
      30,
      "a non-BIR organization keeps the free plan's 30-day window"
    );
    assert.equal(
      birLimits.limits.auditLogDays,
      BIR_AUDIT_LOG_DAYS,
      "a BIR organization is not clamped"
    );

    // Everything else about the plan is unchanged.
    assert.equal(birLimits.limits.invoicesPerMonth, plainLimits.limits.invoicesPerMonth);
  } finally {
    if (stripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = stripeKey;
  }
});
