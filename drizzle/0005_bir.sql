CREATE TABLE "bir_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"action" text NOT NULL,
	"user_id" uuid,
	"before_json" jsonb,
	"after_json" jsonb,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bir_audit_log_action_check" CHECK ("bir_audit_log"."action" IN ('CREATE', 'UPDATE', 'DELETE', 'VOID'))
);
--> statement-breakpoint
ALTER TABLE "bir_audit_log" ADD CONSTRAINT "bir_audit_log_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bir_audit_log_org_created_idx" ON "bir_audit_log" USING btree ("organization_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "bir_audit_log_entity_idx" ON "bir_audit_log" USING btree ("entity_type","entity_id");
--> statement-breakpoint
-- =============================================================================
-- BIR CAS — append-only audit trail.
--
-- Everything below is hand-written SQL, not drizzle-kit output. The table above
-- is generated from lib/db/schema/bir.ts; the triggers cannot be expressed in
-- the Drizzle schema, so they live here and are applied by the same migration
-- runner (`pnpm db:migrate` / scripts/db-migrate.ts) inside one transaction.
--
-- Invariants these triggers establish:
--   Group A: rows in bir_audit_log can never be updated, deleted or truncated.
--   Group B: every change to invoice / bill / journal_entry writes an audit row
--            in the SAME transaction as the change. If the audit write fails,
--            the business write fails with it — there are no unrecorded changes.
--   Group C: the actor is read from the `bir.actor_id` session setting. When it
--            is absent (psql, scripts, bulk import, MCP) the actor is NULL. NULL
--            means "no session context"; no sentinel value is ever written.
--
-- The Group B triggers ONLY insert into bir_audit_log. They never read from or
-- write to invoice / bill / journal_entry.
-- =============================================================================

-- Group A — immutability of the audit log itself ---------------------------
CREATE OR REPLACE FUNCTION "bir_audit_log_block_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $bir_audit_block$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'bir_audit_log is append-only: TRUNCATE is not permitted'
      USING ERRCODE = 'P0001',
            HINT = 'BIR CAS requires an immutable audit trail. Drop the table (superuser) only as a deliberate maintenance action.';
  END IF;

  RAISE EXCEPTION 'bir_audit_log is append-only: % is not permitted', TG_OP
    USING ERRCODE = 'P0001',
          HINT = 'BIR CAS requires an immutable audit trail. Insert a new row instead of modifying history.';
END;
$bir_audit_block$;
--> statement-breakpoint
CREATE TRIGGER "bir_audit_log_block_row_mutation"
BEFORE UPDATE OR DELETE ON "bir_audit_log"
FOR EACH ROW
EXECUTE FUNCTION "bir_audit_log_block_mutation"();
--> statement-breakpoint
CREATE TRIGGER "bir_audit_log_block_truncate"
BEFORE TRUNCATE ON "bir_audit_log"
FOR EACH STATEMENT
EXECUTE FUNCTION "bir_audit_log_block_mutation"();
--> statement-breakpoint
-- Group B — audit writes driven by the core tables -------------------------
CREATE OR REPLACE FUNCTION "bir_audit_log_row_change"()
RETURNS trigger
LANGUAGE plpgsql
AS $bir_audit_row$
DECLARE
  v_action     text;
  v_entity_id  uuid;
  v_org_id     uuid;
  v_before     jsonb;
  v_after      jsonb;
  v_actor      uuid;
  v_ip         text;
  v_user_agent text;
BEGIN
  -- Branch explicitly on TG_OP. OLD is unreliable in an INSERT trigger and NEW
  -- in a DELETE trigger, so neither is referenced outside its own branch.
  IF TG_OP = 'INSERT' THEN
    v_action    := 'CREATE';
    v_entity_id := NEW.id;
    v_org_id    := NEW.organization_id;
    v_before    := NULL;
    v_after     := row_to_json(NEW)::jsonb;
  ELSIF TG_OP = 'UPDATE' THEN
    v_action    := 'UPDATE';
    v_entity_id := NEW.id;
    v_org_id    := NEW.organization_id;
    v_before    := row_to_json(OLD)::jsonb;
    v_after     := row_to_json(NEW)::jsonb;
  ELSIF TG_OP = 'DELETE' THEN
    v_action    := 'DELETE';
    v_entity_id := OLD.id;
    v_org_id    := OLD.organization_id;
    v_before    := row_to_json(OLD)::jsonb;
    v_after     := NULL;
  ELSE
    RAISE EXCEPTION 'bir_audit_log_row_change: unsupported operation %', TG_OP;
  END IF;

  -- Group C — actor resolution. current_setting(..., true) returns NULL when
  -- the setting was never set, so an unauthenticated path records NULL.
  BEGIN
    v_actor := NULLIF(current_setting('bir.actor_id', true), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    -- A malformed actor id must never block an invoice from being raised.
    -- Record NULL and make the fault visible instead of silently hiding it.
    RAISE WARNING 'bir: ignoring malformed bir.actor_id (%) — recording NULL actor',
      current_setting('bir.actor_id', true);
    v_actor := NULL;
  END;

  v_ip         := NULLIF(current_setting('bir.ip_address', true), '');
  v_user_agent := NULLIF(current_setting('bir.user_agent', true), '');

  INSERT INTO "bir_audit_log" (
    "organization_id", "entity_type", "entity_id", "action",
    "user_id", "before_json", "after_json", "ip_address", "user_agent"
  ) VALUES (
    v_org_id, TG_TABLE_NAME, v_entity_id, v_action,
    v_actor, v_before, v_after, v_ip, v_user_agent
  );

  RETURN NULL; -- AFTER trigger: return value is ignored.
END;
$bir_audit_row$;
--> statement-breakpoint
CREATE TRIGGER "bir_audit_invoice_change"
AFTER INSERT OR UPDATE OR DELETE ON "invoice"
FOR EACH ROW
EXECUTE FUNCTION "bir_audit_log_row_change"();
--> statement-breakpoint
CREATE TRIGGER "bir_audit_bill_change"
AFTER INSERT OR UPDATE OR DELETE ON "bill"
FOR EACH ROW
EXECUTE FUNCTION "bir_audit_log_row_change"();
--> statement-breakpoint
CREATE TRIGGER "bir_audit_journal_entry_change"
AFTER INSERT OR UPDATE OR DELETE ON "journal_entry"
FOR EACH ROW
EXECUTE FUNCTION "bir_audit_log_row_change"();