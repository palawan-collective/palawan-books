ALTER TABLE "contact" ADD COLUMN "tin" text;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "branch_code" text DEFAULT '00000';--> statement-breakpoint
ALTER TABLE "invoice" ADD COLUMN "is_tax_inclusive" boolean DEFAULT false NOT NULL;