CREATE TABLE "bir_document_register" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"bir_invoice_number" text NOT NULL,
	"action" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bir_document_register_action_check" CHECK ("bir_document_register"."action" IN ('ISSUED', 'VOID')),
	CONSTRAINT "bir_document_register_void_reason_check" CHECK ("bir_document_register"."action" <> 'VOID' OR ("bir_document_register"."reason" IS NOT NULL AND length(btrim("bir_document_register"."reason")) > 0))
);
--> statement-breakpoint
CREATE TABLE "bir_invoice_sequence" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"current_value" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bir_document_register" ADD CONSTRAINT "bir_document_register_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bir_document_register" ADD CONSTRAINT "bir_document_register_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bir_invoice_sequence" ADD CONSTRAINT "bir_invoice_sequence_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bir_document_register_org_created_idx" ON "bir_document_register" USING btree ("organization_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "bir_document_register_invoice_action_uidx" ON "bir_document_register" USING btree ("invoice_id","action");
--> statement-breakpoint
-- =============================================================================
-- BIR CAS — append-only document register.
--
-- Same treatment as bir_audit_log in 0005_bir.sql (Group A): the register is a
-- permanent record of the document series, so rows can never be updated, deleted
-- or truncated. Superseding a document means inserting a further row (VOID), not
-- editing history.
--
-- Separate function rather than reusing bir_audit_log_block_mutation() because
-- migrations are immutable history: 0005 has already been applied, and editing
-- it would change its recorded hash.
-- =============================================================================
CREATE OR REPLACE FUNCTION "bir_document_register_block_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $bir_register_block$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'bir_document_register is append-only: TRUNCATE is not permitted'
      USING ERRCODE = 'P0001',
            HINT = 'BIR CAS requires the document series to be permanent. Drop the table (superuser) only as a deliberate maintenance action.';
  END IF;

  RAISE EXCEPTION 'bir_document_register is append-only: % is not permitted', TG_OP
    USING ERRCODE = 'P0001',
          HINT = 'A cancelled document is superseded by a VOID row; history is never rewritten.';
END;
$bir_register_block$;
--> statement-breakpoint
CREATE TRIGGER "bir_document_register_block_row_mutation"
BEFORE UPDATE OR DELETE ON "bir_document_register"
FOR EACH ROW
EXECUTE FUNCTION "bir_document_register_block_mutation"();
--> statement-breakpoint
CREATE TRIGGER "bir_document_register_block_truncate"
BEFORE TRUNCATE ON "bir_document_register"
FOR EACH STATEMENT
EXECUTE FUNCTION "bir_document_register_block_mutation"();