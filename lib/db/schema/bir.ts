import {
  pgTable,
  text,
  uuid,
  timestamp,
  jsonb,
  index,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organization } from "./auth";

/**
 * BIR CAS audit trail — append-only.
 *
 * This is deliberately NOT `audit_log`. dubbl's existing table
 * (`lib/db/schema/audit.ts`) is written app-side by `logAudit()`, is fully
 * mutable, is best-effort (a failed write is swallowed) and is windowed by the
 * org's plan (`auditLogDays`). None of that survives a BIR Acknowledgement
 * Certificate review, so BIR records live here instead, written by database
 * triggers in the same transaction as the row change.
 *
 * Immutability is enforced in the database by the triggers created in
 * `drizzle/0005_bir.sql`: UPDATE, DELETE and TRUNCATE all raise an exception.
 * A superuser can still drop the table or disable the trigger — that is the
 * operator's blast radius, not an application path, and it is why the archive
 * job (Commit 1.4) exports to object storage as well.
 */
export const birAuditLog = pgTable(
  "bir_audit_log",
  {
    id: uuid("id")
      .primaryKey()
      .defaultRandom(),
    // No onDelete cascade: the audit trail must outlive the organization row.
    // Consequence: a hard DELETE of `organization` now fails while BIR audit
    // rows reference it. That is the intended trade-off under BIR retention
    // rules (organizations are soft-deleted via `organization.deleted_at`).
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id),
    entityType: text("entity_type").notNull(), // 'invoice' | 'bill' | 'journal_entry'
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(), // CREATE | UPDATE | DELETE | VOID
    // Deliberately NOT a foreign key to `users`. The value comes from the
    // `bir.actor_id` session setting, which can be absent (scripts, psql, bulk
    // import) or stale. An FK here would make a trigger-written audit row fail
    // the whole business transaction over an unknown actor — unacceptable for
    // an invoicing system. NULL means "no session actor context", never a
    // sentinel.
    userId: uuid("user_id"),
    beforeJson: jsonb("before_json").$type<Record<string, unknown>>(),
    afterJson: jsonb("after_json").$type<Record<string, unknown>>(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    // Primary read path: "show me this org's trail, newest first".
    index("bir_audit_log_org_created_idx").on(
      table.organizationId,
      table.createdAt.desc()
    ),
    // Secondary: "show me every change to this invoice".
    index("bir_audit_log_entity_idx").on(table.entityType, table.entityId),
    check(
      "bir_audit_log_action_check",
      sql`${table.action} IN ('CREATE', 'UPDATE', 'DELETE', 'VOID')`
    ),
  ]
);

export type BirAuditLogRow = typeof birAuditLog.$inferSelect;
export type BirAuditAction = "CREATE" | "UPDATE" | "DELETE" | "VOID";
