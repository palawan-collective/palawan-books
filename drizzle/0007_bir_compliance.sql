ALTER TABLE "organization" ADD COLUMN "bir_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bir_document_register" ADD COLUMN "actor_id" uuid;
--> statement-breakpoint
-- =============================================================================
-- BIR CAS — invoice numbering, enforced by the database.
--
-- Number allocation is a TRIGGER, not application code, because an issued
-- invoice must never exist without a number. Five different code paths move an
-- invoice to a posted state (single send, bulk send, MCP bulk send, recurring
-- generation, Stripe sync) and any future one would have to remember to
-- allocate. A trigger cannot be forgotten, and it also covers direct SQL —
-- which is exactly how an automated integration or a maintenance script would
-- otherwise issue an unnumbered document.
--
-- Numbering is idempotent: an invoice that already has an ISSUED register row
-- keeps its number, so a repeated status change cannot renumber a document.
-- =============================================================================

-- The session actor, or NULL when there is no session context. Shared by the
-- allocator here and by the TypeScript void path, so both record the actor the
-- same way. A malformed value degrades to NULL instead of failing the business
-- transaction: an unparseable actor id must never stop an invoice being issued
-- or cancelled.
CREATE OR REPLACE FUNCTION "bir_current_actor"()
RETURNS uuid
LANGUAGE plpgsql
AS $bir_actor$
BEGIN
  RETURN NULLIF(current_setting('bir.actor_id', true), '')::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RAISE WARNING 'bir: ignoring malformed bir.actor_id (%) — recording NULL actor',
    current_setting('bir.actor_id', true);
  RETURN NULL;
END;
$bir_actor$;
--> statement-breakpoint
-- Allocate (or return) the BIR number for one invoice.
--
-- The counter is locked with SELECT ... FOR UPDATE for the remainder of the
-- calling transaction, so concurrent finalizations serialize instead of racing.
-- The increment is an ordinary row UPDATE, so a rollback releases the number
-- rather than burning it — a PostgreSQL SEQUENCE could not promise that.
CREATE OR REPLACE FUNCTION "bir_issue_invoice_number"(
  p_organization_id uuid,
  p_invoice_id uuid,
  p_document_date date
)
RETURNS text
LANGUAGE plpgsql
AS $bir_issue$
DECLARE
  v_actor    uuid;
  v_existing text;
  v_current  integer;
  v_number   text;
BEGIN
  -- Idempotent: never renumber a document.
  SELECT r."bir_invoice_number" INTO v_existing
    FROM "bir_document_register" r
   WHERE r."invoice_id" = p_invoice_id
     AND r."action" = 'ISSUED'
   LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  -- First invoice for this organization: create its counter row. Safe under
  -- concurrency — a second transaction inserting the same primary key waits for
  -- the first to commit and then does nothing.
  INSERT INTO "bir_invoice_sequence" ("organization_id", "current_value")
  VALUES (p_organization_id, 0)
  ON CONFLICT ("organization_id") DO NOTHING;

  SELECT s."current_value" INTO v_current
    FROM "bir_invoice_sequence" s
   WHERE s."organization_id" = p_organization_id
   FOR UPDATE;

  IF v_current IS NULL THEN
    RAISE EXCEPTION 'BIR invoice sequence row missing for organization %', p_organization_id;
  END IF;

  v_current := v_current + 1;

  UPDATE "bir_invoice_sequence"
     SET "current_value" = v_current, "updated_at" = now()
   WHERE "organization_id" = p_organization_id;

  v_number := 'INV-'
    || to_char(COALESCE(p_document_date, CURRENT_DATE), 'YYYY')
    || '-'
    || lpad(v_current::text, 6, '0');

  -- Actor, same source as the audit triggers. Automated paths (recurring
  -- generation, Stripe sync, scripts, psql) have no session, so the actor is
  -- NULL — correct and expected for a machine-issued document.
  v_actor := "bir_current_actor"();

  INSERT INTO "bir_document_register"
    ("organization_id", "invoice_id", "bir_invoice_number", "action", "actor_id")
  VALUES (p_organization_id, p_invoice_id, v_number, 'ISSUED', v_actor);

  RETURN v_number;
END;
$bir_issue$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "bir_issue_number_on_finalize"()
RETURNS trigger
LANGUAGE plpgsql
AS $bir_issue_trigger$
BEGIN
  PERFORM "bir_issue_invoice_number"(NEW."organization_id", NEW."id", NEW."issue_date");
  RETURN NULL; -- AFTER trigger: return value is ignored.
END;
$bir_issue_trigger$;
--> statement-breakpoint
-- A status change INTO a posted state is the moment a document becomes issued.
CREATE TRIGGER "bir_issue_invoice_number_on_finalize"
AFTER UPDATE ON "invoice"
FOR EACH ROW
WHEN (
  OLD."status" IS DISTINCT FROM NEW."status"
  AND NEW."status" IN ('sent', 'partial', 'paid')
)
EXECUTE FUNCTION "bir_issue_number_on_finalize"();
--> statement-breakpoint
-- Defence in depth: no code path inserts an invoice directly as posted today,
-- but one could be added, and an invoice that is born issued must be numbered
-- too. Same idempotent function, so this cannot double-number.
CREATE TRIGGER "bir_issue_invoice_number_on_insert"
AFTER INSERT ON "invoice"
FOR EACH ROW
WHEN (NEW."status" IN ('sent', 'partial', 'paid'))
EXECUTE FUNCTION "bir_issue_number_on_finalize"();