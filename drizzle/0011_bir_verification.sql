ALTER TABLE "organization" ADD COLUMN "tax_type" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "bir_2303_url" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "is_bir_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "psic_code" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "address_barangay" text;
