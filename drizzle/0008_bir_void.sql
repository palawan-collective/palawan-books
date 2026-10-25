-- =============================================================================
-- BIR CAS — voiding, enforced by the database.
--
-- Symmetry with issuance (0007_bir_compliance.sql). Issuing is trigger-driven so
-- that no code path can post an unnumbered document; cancelling one has the same
-- problem in reverse. Only the void ROUTE knew how to write a VOID row, so a
-- script, an integration or the MCP tool that runs `UPDATE invoice SET status =
-- 'void'` would cancel a document in the series without recording why — leaving
-- the Sales Book audit incomplete.
--
-- The canceller's reason travels in the `bir.void_reason` session setting, set by
-- the caller inside the SAME transaction as the status change (set_config with
-- is_local => true). When nobody set one — a script, a migration, an automated
-- reversal — the reason defaults to 'Voided by system or script' rather than
-- leaving the register silent.
--
-- No schema change accompanies this migration; it adds functions and a trigger
-- only, which is why 0008_snapshot.json mirrors 0007's shape.
-- =============================================================================

-- Record the cancellation of an issued document. Idempotent, and a no-op for an
-- invoice that never carried a number (a draft has no slot in the series).
CREATE OR REPLACE FUNCTION "bir_void_invoice_number"(
  p_organization_id uuid,
  p_invoice_id uuid,
  p_reason text
)
RETURNS text
LANGUAGE plpgsql
AS $bir_void$
DECLARE
  v_issued text;
  v_reason text;
BEGIN
  SELECT r."bir_invoice_number" INTO v_issued
    FROM "bir_document_register" r
   WHERE r."invoice_id" = p_invoice_id
     AND r."action" = 'ISSUED'
   LIMIT 1;

  IF v_issued IS NULL THEN
    RETURN NULL; -- never issued: nothing to cancel, no register row is written
  END IF;

  -- Idempotent: a repeated void must not violate the unique (invoice_id, action)
  -- index and abort the caller's transaction. The row already explains itself.
  IF EXISTS (
    SELECT 1 FROM "bir_document_register"
     WHERE "invoice_id" = p_invoice_id
       AND "action" = 'VOID'
  ) THEN
    RETURN v_issued;
  END IF;

  v_reason := COALESCE(
    NULLIF(btrim(COALESCE(p_reason, '')), ''),
    'Voided by system or script'
  );

  INSERT INTO "bir_document_register"
    ("organization_id", "invoice_id", "bir_invoice_number", "action", "reason", "actor_id")
  VALUES (
    p_organization_id, p_invoice_id, v_issued, 'VOID', v_reason, "bir_current_actor"()
  );

  RETURN v_issued;
END;
$bir_void$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "bir_void_number_on_void"()
RETURNS trigger
LANGUAGE plpgsql
AS $bir_void_trigger$
BEGIN
  -- The session reason, or NULL so the function applies its documented default.
  PERFORM "bir_void_invoice_number"(
    NEW."organization_id",
    NEW."id",
    NULLIF(current_setting('bir.void_reason', true), '')
  );
  RETURN NULL; -- AFTER trigger: return value is ignored.
END;
$bir_void_trigger$;
--> statement-breakpoint
-- A status change INTO 'void' is the moment a document leaves the active series
-- (while keeping its number). Note there is deliberately no INSERT counterpart:
-- an invoice created directly as void was never issued, so there is nothing to
-- cancel and no VOID row to write.
CREATE TRIGGER "bir_void_invoice_number_on_void"
AFTER UPDATE ON "invoice"
FOR EACH ROW
WHEN (
  OLD."status" IS DISTINCT FROM NEW."status"
  AND NEW."status" = 'void'
)
EXECUTE FUNCTION "bir_void_number_on_void"();
