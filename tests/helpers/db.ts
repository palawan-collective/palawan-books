/**
 * Lifecycle helper for database-backed tests (the BIR suite).
 *
 * Connects to a dedicated `postgres_test` database on the local compose
 * Postgres (host port 5433 — see docker-compose.override.yml), applies the
 * committed Drizzle migrations to it, and tears it down afterwards.
 *
 * Design notes
 * ------------
 * - Migrations are applied with drizzle's own migrator, i.e. the exact code
 *   path production uses (`scripts/db-migrate.ts`). That means `drizzle/0005_bir.sql`
 *   must be registered in `drizzle/meta/_journal.json` — if it is not, this
 *   helper silently skips it and every BIR test fails loudly. That is a
 *   feature: it keeps the test suite honest about migration registration.
 * - Fresh state is achieved by DROPPING the schemas, not by truncating. The
 *   spec asked for truncate-and-reset, but `bir_audit_log` rejects TRUNCATE by
 *   design (Group A triggers in 0005_bir.sql) — and "remove all rows" is
 *   exactly the operation BIR forbids on an audit trail. Dropping the schema is
 *   the equivalent reset that the database is willing to perform, and a
 *   superuser is required for both, so it adds no new attack surface.
 * - The `drizzle` bookkeeping schema must be dropped too, otherwise the
 *   migrator sees its migration table and skips everything.
 * - No new dependencies: `pg` and `drizzle-orm` are already runtime deps.
 *
 * IMPORTANT: these tests share one database and one schema. Test FILES must not
 * run concurrently. `package.json` pins `--test-concurrency=1` for this reason.
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "drizzle");

/** Mirrors docker-compose.yml credentials, on the override's host port. */
const DEFAULT_TEST_URL = "postgresql://dubbl:dubbl@localhost:5433/postgres_test";

export function readEnvLocal(cwd = process.cwd()): Record<string, string> {
  const file = path.join(cwd, ".env.local");
  if (!fs.existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/**
 * Resolve the test database URL: explicit env var, then `.env.local`, then the
 * documented local default. `pnpm test` does not load `.env.local`, which is
 * why the file is parsed here rather than assumed to be in the environment.
 */
export function resolveTestDatabaseUrl(): string {
  const fromEnv = process.env.TEST_DATABASE_URL;
  if (fromEnv) return fromEnv;
  const fromFile = readEnvLocal().TEST_DATABASE_URL;
  if (fromFile) return fromFile;
  return DEFAULT_TEST_URL;
}

/**
 * Refuse to operate on anything that is not a `*_test` database. This helper
 * drops schemas; pointing it at the development or production database would be
 * catastrophic and this guard makes that a hard error instead.
 */
function assertTestDatabase(url: string): { url: string; databaseName: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`TEST_DATABASE_URL is not a valid URL: ${url}`);
  }
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Refusing to run destructive test setup against database "${databaseName}". ` +
        `The test database name must end with "_test".`
    );
  }
  return { url, databaseName };
}

/**
 * Create `postgres_test` if it does not exist yet. Idempotent. Uses the
 * `postgres` maintenance database on the same server.
 */
export async function ensureTestDatabase(url = resolveTestDatabaseUrl()): Promise<void> {
  const { databaseName } = assertTestDatabase(url);
  const maintenance = new URL(url);
  maintenance.pathname = "/postgres";

  const client = new pg.Client({ connectionString: maintenance.toString() });
  await client.connect();
  try {
    const existing = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [databaseName]
    );
    if (existing.rowCount === 0) {
      // Identifiers cannot be parameterised; databaseName is validated above to
      // be a `*_test` name, and is quoted here.
      await client.query(`CREATE DATABASE "${databaseName.replace(/"/g, '""')}"`);
    }
  } finally {
    await client.end();
  }
}

/** Drop both schemas so the migrator starts from a genuinely empty database. */
export async function dropSchemas(pool: pg.Pool): Promise<void> {
  await pool.query(`DROP SCHEMA IF EXISTS "public" CASCADE`);
  await pool.query(`DROP SCHEMA IF EXISTS "drizzle" CASCADE`);
  await pool.query(`CREATE SCHEMA "public"`);
}

/** Drop, recreate and re-migrate. Leaves an empty schema with all migrations applied. */
export async function resetSchema(pool: pg.Pool): Promise<void> {
  await dropSchemas(pool);
  await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_DIR });
}

/**
 * Ensure the database exists, apply every committed migration from scratch, and
 * hand back a pool. Call once per test file (in `before`).
 */
export async function setupTestDb(): Promise<pg.Pool> {
  const url = resolveTestDatabaseUrl();
  assertTestDatabase(url);
  await ensureTestDatabase(url);

  const pool = new pg.Pool({ connectionString: url, max: 5 });
  await resetSchema(pool);
  return pool;
}

/**
 * Teardown: leave the database with no data and close the pool.
 * Equivalent to the requested truncate-all, which the audit log refuses.
 */
export async function teardownTestDb(pool: pg.Pool): Promise<void> {
  try {
    await dropSchemas(pool);
  } finally {
    await pool.end();
  }
}

// ---------------------------------------------------------------------------
// Minimal fixtures
//
// Just enough rows to satisfy the NOT NULL + FK constraints on the tables the
// BIR triggers watch. Deliberately hand-written SQL rather than the drizzle
// schema objects, so the tests exercise the real tables and stay independent of
// application code.
// ---------------------------------------------------------------------------

export interface SeededOrg {
  organizationId: string;
  contactId: string;
}

let slugCounter = 0;

/** Insert one organization and one customer contact. Returns their ids. */
export async function seedOrgWithContact(
  pool: pg.Pool,
  label = "bir-test"
): Promise<SeededOrg> {
  slugCounter += 1;
  const slug = `${label}-${process.pid}-${slugCounter}`;

  const org = await pool.query<{ id: string }>(
    `INSERT INTO "organization" ("name", "slug") VALUES ($1, $2) RETURNING "id"`,
    [`BIR Test Org ${slug}`, slug]
  );
  const organizationId = org.rows[0].id;

  const contact = await pool.query<{ id: string }>(
    `INSERT INTO "contact" ("organization_id", "name") VALUES ($1, $2) RETURNING "id"`,
    [organizationId, "Test Customer"]
  );

  return { organizationId, contactId: contact.rows[0].id };
}

/**
 * Insert `count` invoices. With `count > 1` they go in a single statement, which
 * is how the per-row trigger behaviour is proven.
 */
export async function insertInvoices(
  pool: pg.Pool,
  org: SeededOrg,
  count = 1,
  numberPrefix = "BIR-TEST"
): Promise<string[]> {
  const values: string[] = [];
  const params: unknown[] = [];
  for (let i = 0; i < count; i += 1) {
    const base = params.length;
    values.push(
      `($${base + 1}, $${base + 2}, $${base + 3}, DATE '2026-01-15', DATE '2026-02-15')`
    );
    params.push(
      org.organizationId,
      org.contactId,
      `${numberPrefix}-${Date.now()}-${i}`
    );
  }

  const result = await pool.query<{ id: string }>(
    `INSERT INTO "invoice" ("organization_id", "contact_id", "invoice_number", "issue_date", "due_date")
     VALUES ${values.join(", ")}
     RETURNING "id"`,
    params
  );
  return result.rows.map((row) => row.id);
}
