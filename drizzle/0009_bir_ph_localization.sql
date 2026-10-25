ALTER TYPE "public"."tax_rate_kind" ADD VALUE 'zero_rated' BEFORE 'exempt';--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "registered_name" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "tin" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "branch_code" text DEFAULT '00000';--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "rdo_code" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "vat_registered" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bill" ADD COLUMN "supplier_invoice_number" text;