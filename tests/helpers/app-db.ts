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
 * Consequences worth knowing:
 * - Tests exercise the real modules against the real schema, not a reimplementation.
 * - The app pool (max 10) and the helper pool from ./db are separate connections
 *   to the same database. That is intended: the helper owns schema lifecycle.
 * - Each test file runs in its own process (node --test), so the pool dies with it.
 */
import { resolveTestDatabaseUrl } from "./db";

process.env.DATABASE_URL = resolveTestDatabaseUrl();

const [dbModule, actorModule, sequenceModule, registerModule] = await Promise.all([
  import("../../lib/db"),
  import("../../lib/bir/audit/with-actor"),
  import("../../lib/bir/numbering/sequence"),
  import("../../lib/bir/numbering/register"),
]);

/** The application's drizzle instance, bound to the test database. */
export const appDb = dbModule.db;

export const { withActor, setBirActor, actorFromRequest } = actorModule;
export const {
  getNextBirNumber,
  getBirSequenceValue,
  formatBirInvoiceNumber,
  yearFromDocumentDate,
} = sequenceModule;
export const { issueBirNumber, voidBirNumber, findIssuedBirNumber } = registerModule;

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
