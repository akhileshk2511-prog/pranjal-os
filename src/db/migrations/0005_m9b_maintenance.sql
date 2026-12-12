-- M9-B: maintenance requests get tenant and landlord visibility flags, the final bill and who pays it.
ALTER TABLE "maintenance_requests" ADD COLUMN IF NOT EXISTS "visible_to_tenant" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD COLUMN IF NOT EXISTS "visible_to_landlord" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD COLUMN IF NOT EXISTS "actual_cost_paise" bigint;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD COLUMN IF NOT EXISTS "cost_borne_by" text;--> statement-breakpoint
ALTER TABLE "maintenance_requests" DROP CONSTRAINT IF EXISTS "maintenance_cost_borne_by_check";--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_cost_borne_by_check" CHECK ("cost_borne_by" is null or "cost_borne_by" in ('owner','tenant','agency'));
