CREATE TYPE "public"."ui_mode" AS ENUM('Pro', 'Simple');--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "ui_mode" "ui_mode" DEFAULT 'Simple' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice" ADD COLUMN "is_ewt_withheld" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice" ADD COLUMN "ewt_amount" integer DEFAULT 0 NOT NULL;
