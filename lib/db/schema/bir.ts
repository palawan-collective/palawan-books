import {
  pgTable,
  text,
  uuid,
  integer,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organization } from "./auth";
import { invoice } from "./invoicing";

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

/**
 * The BIR invoice number counter — one row per organization.
 *
 * This is a TABLE, not a PostgreSQL SEQUENCE, and that is the whole point: a
 * real sequence is non-transactional and keeps advancing even when the
 * transaction rolls back, which burns a number and leaves a gap in the series.
 * BIR requires a gapless series, so the counter is a row that is locked with
 * SELECT ... FOR UPDATE for the duration of the issuing transaction. If that
 * transaction rolls back, the increment rolls back with it and the number is
 * simply handed out again to the next document.
 *
 * `current_value` is monotonic for the life of the organization: numbers are
 * never reused or renumbered, in line with "voided invoices retain their number".
 */
export const birInvoiceSequence = pgTable("bir_invoice_sequence", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organization.id),
  currentValue: integer("current_value").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .defaultNow()
    .notNull(),
});

/**
 * The BIR document register: the authoritative record of which BIR number was
 * issued to which invoice, and whether it was later cancelled.
 *
 * Append-only, enforced by triggers in `drizzle/0006_bir_numbering.sql` — a row
 * can never be updated or deleted, only superseded by a new row. A cancelled
 * invoice keeps its ISSUED row (the number stays reserved in the series) and
 * gains a VOID row explaining why.
 *
 * `invoice_id` has a NO ACTION foreign key on purpose: an invoice that has been
 * issued a BIR number can no longer be hard-deleted, even though dubbl's own
 * API only ever soft-deletes. Destroying an issued document is exactly what BIR
 * prohibits, so the database refuses it rather than trusting the application.
 */
export const birDocumentRegister = pgTable(
  "bir_document_register",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoice.id),
    birInvoiceNumber: text("bir_invoice_number").notNull(),
    action: text("action").notNull(), // ISSUED | VOID
    reason: text("reason"), // required in practice for VOID, enforced by CHECK
    // Who issued or cancelled the document, read from the `bir.actor_id` session
    // setting — the same source the audit triggers use. NULL is correct and
    // expected for automated paths (recurring generation, Stripe sync, scripts,
    // psql) that have no user session. No FK to `users`, for the same reason as
    // bir_audit_log: an unknown actor must never fail a business transaction.
    actorId: uuid("actor_id"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("bir_document_register_org_created_idx").on(
      table.organizationId,
      table.createdAt.desc()
    ),
    // An invoice can be issued exactly once and voided exactly once. This is the
    // database-level guard against double-numbering a document, which is the one
    // failure mode that would invalidate the whole series.
    uniqueIndex("bir_document_register_invoice_action_uidx").on(
      table.invoiceId,
      table.action
    ),
    check(
      "bir_document_register_action_check",
      sql`${table.action} IN ('ISSUED', 'VOID')`
    ),
    check(
      "bir_document_register_void_reason_check",
      sql`${table.action} <> 'VOID' OR (${table.reason} IS NOT NULL AND length(btrim(${table.reason})) > 0)`
    ),
  ]
);

export type BirDocumentRegisterRow = typeof birDocumentRegister.$inferSelect;
export type BirDocumentRegisterAction = "ISSUED" | "VOID";
