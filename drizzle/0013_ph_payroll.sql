-- PH payroll rule-pack linkage and minimum-wage-earner flag (additive only).
ALTER TABLE "payroll_run" ADD COLUMN "rule_pack_code" text;
--> statement-breakpoint
ALTER TABLE "payroll_employee" ADD COLUMN "is_minimum_wage_earner" boolean DEFAULT false NOT NULL;
