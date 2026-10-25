/**
 * The BIR verification lockdown, end to end.
 *
 * The claim under test is narrow and legal: an organization whose Certificate of
 * Registration has not been uploaded *and* verified must not be able to issue or
 * print a BIR document, or export a BIR return — but must still be able to keep
 * drafts.
 *
 * These call the real route handlers with a real API key rather than the helper
 * functions, because the failure mode that matters is "someone forgot to call
 * the guard in one of the three routes", and a unit test of the guard cannot see
 * that. Authentication goes through the API-key branch of `getAuthContext`, so
 * no session mocking is involved and the request path is the one a customer (or
 * their integration) actually takes.
 *
 * What is *not* covered here, deliberately: the multipart upload itself. It
 * writes to S3/MinIO, and the one existing storage-dependent test is skipped
 * when object storage is unavailable. The upload is therefore simulated by
 * writing the object key the upload route would have written — the column is the
 * only thing the compliance gate reads.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { setupTestDb, teardownTestDb } from "../helpers/db";
import { closeAppDb } from "../helpers/app-db";
import { POST as sendInvoice } from "../../app/api/v1/invoices/[id]/send/route";
import { GET as getBirReport } from "../../app/api/v1/bir/reports/[type]/route";
import { POST as verifyBirRegistration } from "../../app/api/v1/organization/bir-2303/verify/route";
import {
  BIR_VERIFICATION_MESSAGE,
  birComplianceBlockers,
  isBirCompliant,
} from "../../lib/bir/compliance";
import { assertBirCompliant } from "../../lib/bir/compliance-guard";

let pool: Pool;
let organizationId: string;
let draftInvoiceId: string;
/** `Authorization` header value for every request below. */
let authorization: string;

const BASE = "http://localhost:3000";

/** One org, one owner, one pro-or-unlimited subscription, one API key. */
async function seedTenant(): Promise<void> {
  const user = await pool.query<{ id: string }>(
    `INSERT INTO "users" ("email", "name") VALUES ($1, $2) RETURNING "id"`,
    [`bir-compliance-${Date.now()}@test.local`, "BIR Compliance Tester"]
  );
  const userId = user.rows[0].id;

  const org = await pool.query<{ id: string }>(
    `INSERT INTO "organization" ("name", "slug", "country_code", "country", "default_currency")
     VALUES ($1, $2, 'PH', 'PH', 'PHP')
     RETURNING "id"`,
    ["BIR Compliance Org", `bir-compliance-${Date.now()}`]
  );
  organizationId = org.rows[0].id;

  await pool.query(
    `INSERT INTO "member" ("organization_id", "user_id", "role") VALUES ($1, $2, 'owner')`,
    [organizationId, userId]
  );

  await pool.query(
    `INSERT INTO "subscription" ("organization_id", "plan", "status") VALUES ($1, 'free', 'active')`,
    [organizationId]
  );

  const contact = await pool.query<{ id: string }>(
    `INSERT INTO "contact" ("organization_id", "name") VALUES ($1, 'Test Customer') RETURNING "id"`,
    [organizationId]
  );

  const invoice = await pool.query<{ id: string }>(
    `INSERT INTO "invoice" ("organization_id", "contact_id", "invoice_number", "issue_date", "due_date", "currency_code")
     VALUES ($1, $2, $3, DATE '2026-02-01', DATE '2026-03-01', 'PHP')
     RETURNING "id"`,
    [organizationId, contact.rows[0].id, `BIR-COMP-${Date.now()}`]
  );
  draftInvoiceId = invoice.rows[0].id;

  const rawKey = `dk_${randomBytes(24).toString("hex")}`;
  await pool.query(
    `INSERT INTO "api_key" ("organization_id", "name", "key_hash", "key_prefix", "created_by")
     VALUES ($1, 'compliance-test', $2, $3, $4)`,
    [
      organizationId,
      createHash("sha256").update(rawKey).digest("hex"),
      rawKey.slice(0, 10),
      userId,
    ]
  );
  authorization = `Bearer ${rawKey}`;
}

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`${BASE}${path}`, {
    ...init,
    headers: { authorization, "content-type": "application/json", ...(init.headers ?? {}) },
  });
}

/** POST the finalize route for the draft invoice and return the response. */
async function finalizeDraft(): Promise<Response> {
  return sendInvoice(
    request(`/api/v1/invoices/${draftInvoiceId}/send`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
    { params: Promise.resolve({ id: draftInvoiceId }) }
  );
}

/** GET one BIR report and return the response. */
async function fetchSalesBook(): Promise<Response> {
  return getBirReport(
    request("/api/v1/bir/reports/sales-book?startDate=2026-01-01&endDate=2026-12-31"),
    { params: Promise.resolve({ type: "sales-book" }) }
  );
}

before(async () => {
  pool = await setupTestDb();
  await seedTenant();
});

after(async () => {
  await teardownTestDb(pool);
  await closeAppDb();
});

// ── 1. Defaults ────────────────────────────────────────────────────────────

test("a new organization is unverified and not BIR compliant", async () => {
  const org = await pool.query<{
    is_bir_verified: boolean;
    tin: string | null;
    bir_2303_url: string | null;
  }>(
    `INSERT INTO "organization" ("name", "slug")
     VALUES ('Fresh Org', $1)
     RETURNING "is_bir_verified", "tin", "bir_2303_url"`,
    [`fresh-${Date.now()}`]
  );
  const row = org.rows[0];

  assert.equal(row.is_bir_verified, false, "is_bir_verified must default to false");
  assert.equal(isBirCompliant(row), false);
});

test("compliance needs all three conditions, not any one of them", () => {
  const tin = "123456789";
  const doc = "org/bir-2303/file.pdf";

  assert.equal(isBirCompliant(null), false);
  assert.equal(isBirCompliant({}), false);
  assert.equal(isBirCompliant({ tin }), false, "TIN alone is not a registration");
  assert.equal(isBirCompliant({ tin, bir2303Url: doc }), false, "an unverified upload is not a registration");
  assert.equal(isBirCompliant({ tin, isBirVerified: true }), false, "verification without a document is not a registration");
  assert.equal(isBirCompliant({ bir2303Url: doc, isBirVerified: true }), false, "verification without a TIN is not a registration");
  assert.equal(isBirCompliant({ tin: "   ", bir2303Url: doc, isBirVerified: true }), false, "whitespace is not a TIN");
  assert.equal(isBirCompliant({ tin, bir2303Url: doc, isBirVerified: true }), true);
});

test("the blocker list names the missing steps", () => {
  assert.deepEqual(birComplianceBlockers({ tin: "123456789" }), [
    "BIR Form 2303 (Certificate of Registration) has not been uploaded.",
    "Registration has not been verified yet.",
  ]);
  assert.deepEqual(birComplianceBlockers({ tin: "123456789", bir2303Url: "x", isBirVerified: true }), []);
});

// ── 2. Lockdown while unverified ───────────────────────────────────────────

test("finalizing a draft is refused with 403 while unverified", async () => {
  const res = await finalizeDraft();
  assert.equal(res.status, 403);

  const body = (await res.json()) as { error: string };
  assert.equal(body.error, BIR_VERIFICATION_MESSAGE);
});

test("the guard throws an AuthError, which is what becomes the 403", async () => {
  await assert.rejects(
    () => assertBirCompliant(organizationId),
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.equal((err as { status?: number }).status, 403);
      assert.equal(err.message, BIR_VERIFICATION_MESSAGE);
      return true;
    }
  );
});

test("BIR report endpoints are refused with 403 while unverified", async () => {
  // Every report type goes through the same route, so one representative call
  // proves the gate is on the route rather than on a single builder.
  const res = await fetchSalesBook();
  assert.equal(res.status, 403);
  const body = (await res.json()) as { error: string };
  assert.equal(body.error, BIR_VERIFICATION_MESSAGE);
});

// ── 3. Upload + verify unlocks it ──────────────────────────────────────────

test("uploading the 2303 alone does not unlock finalizing", async () => {
  // What POST /api/v1/organization/bir-2303 writes once the bytes are stored.
  await pool.query(
    `UPDATE "organization"
       SET "bir_2303_url" = $1, "tin" = '123456789', "branch_code" = '00000'
     WHERE "id" = $2`,
    [`${organizationId}/bir-2303/test.pdf`, organizationId]
  );

  const res = await finalizeDraft();
  assert.equal(res.status, 403, "an uploaded but unverified COR must still be locked");
  assert.equal(((await res.json()) as { error: string }).error, BIR_VERIFICATION_MESSAGE);
});

test("verification unlocks the finalize route", async () => {
  const res = await verifyBirRegistration(
    request("/api/v1/organization/bir-2303/verify", { method: "POST" })
  );
  assert.equal(res.status, 200);

  const org = await pool.query<{ is_bir_verified: boolean }>(
    `SELECT "is_bir_verified" FROM "organization" WHERE "id" = $1`,
    [organizationId]
  );
  assert.equal(org.rows[0].is_bir_verified, true);

  const finalize = await finalizeDraft();
  assert.equal(finalize.status, 200, "a verified organization must not be blocked by the BIR gate");
  const body = (await finalize.json().catch(() => ({}))) as { error?: string };
  assert.notEqual(body.error, BIR_VERIFICATION_MESSAGE);
});

test("verification unlocks the BIR reports", async () => {
  const res = await fetchSalesBook();
  assert.equal(res.status, 200);
  const body = (await res.json()) as { type: string; data: unknown };
  assert.equal(body.type, "sales-book");
});
