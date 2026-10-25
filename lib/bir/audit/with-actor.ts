/**
 * Actor attribution for BIR audit rows.
 *
 * The audit triggers (drizzle/0005_bir.sql, Group C) read three PostgreSQL
 * session settings — `bir.actor_id`, `bir.ip_address`, `bir.user_agent` — and
 * copy them onto every audit row they write. Nothing sets them by default, so
 * rows written by dubbl's own routes, scripts, psql or bulk imports record a
 * NULL actor. NULL means "no session context"; it is never a sentinel.
 *
 * Why this is a wrapper and not middleware on `lib/db`:
 * dubbl has no request-scoped transaction. `db` is a single module-level
 * drizzle(pool) and routes issue bare autocommit statements. `SET LOCAL` has no
 * effect outside a transaction, and the session-level equivalent
 * (`set_config(..., false)`) would persist on a pooled connection and leak one
 * request's actor onto whichever request reuses that connection — an audit trail
 * that names the wrong person is worse than one that names nobody. So the actor
 * is applied inside an explicit transaction that the caller owns.
 *
 * Two entry points:
 *   - `withActor(...)` opens the transaction for you (BIR-owned writes, tests).
 *   - `setBirActor(tx, ...)` applies the settings to a transaction you already
 *     have. dubbl's invoice send/void routes already run their mutation in one
 *     `db.transaction`, and that transaction must not be nested, so those call
 *     this as their first statement.
 *
 * The same mechanism carries the void reason (`bir.void_reason`), read by the
 * cancellation trigger in drizzle/0008_bir_void.sql. It must be set inside the
 * transaction that performs the status change — see setBirVoidReason().
 */
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

/**
 * dubbl's own transaction type, matching lib/api/journal-automation.ts so BIR
 * helpers can be passed the same `tx` as the surrounding route.
 */
export type BirTx = Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];

export interface BirActor {
  userId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Apply the actor to an existing transaction.
 *
 * `set_config(name, value, is_local => true)` is `SET LOCAL` with a bind
 * parameter, so values are never interpolated into SQL. An empty string means
 * "unset" — the trigger maps it back to NULL via NULLIF, which is why we pass ""
 * rather than the literal text "null".
 *
 * `is_local => true` scopes the setting to the transaction: it reverts
 * automatically on COMMIT or ROLLBACK and cannot leak to the next request that
 * borrows the connection.
 */
export async function setBirActor(tx: BirTx, actor: BirActor): Promise<void> {
  await tx.execute(sql`select set_config('bir.actor_id', ${actor.userId ?? ""}, true)`);
  await tx.execute(
    sql`select set_config('bir.ip_address', ${actor.ipAddress ?? ""}, true)`
  );
  await tx.execute(
    sql`select set_config('bir.user_agent', ${actor.userAgent ?? ""}, true)`
  );
}

/**
 * Set the reason a document is being cancelled, for the void trigger to read.
 *
 * MUST be called inside the same transaction as the `UPDATE invoice ... status =
 * 'void'` statement that triggers it. `is_local => true` means the setting lives
 * only until that transaction ends, so a call made in a separate transaction (or
 * outside one) is invisible to the trigger and the register would fall back to
 * "Voided by system or script".
 */
export async function setBirVoidReason(
  tx: BirTx,
  reason: string | null | undefined
): Promise<void> {
  await tx.execute(sql`select set_config('bir.void_reason', ${reason ?? ""}, true)`);
}

/**
 * Run `fn` in a transaction with the actor set, so that any audit rows written
 * by the Group B triggers during `fn` are attributed to this user.
 */
export async function withActor<T>(
  userId: string | null,
  ip: string | null,
  userAgent: string | null,
  fn: (tx: BirTx) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    await setBirActor(tx, { userId, ipAddress: ip, userAgent });
    return fn(tx);
  });
}

/**
 * Build an actor from a request, using the same header precedence as dubbl's
 * own app-level audit writer (lib/api/audit.ts) so the two trails agree on who
 * and where.
 *
 * Note: that helper is deliberately not called from BIR code — the BIR trail is
 * written by database triggers, not by application calls, and
 * tests/bir/audit-coverage.test.ts enforces the separation.
 */
export function actorFromRequest(request: Request, userId: string | null): BirActor {
  const ipAddress =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    null;
  return {
    userId,
    ipAddress,
    userAgent: request.headers.get("user-agent") || null,
  };
}
