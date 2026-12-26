ALTER TABLE "payments" DROP CONSTRAINT "payments_event_id_events_id_fk";
--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_host_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "event_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "host_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "event_title" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "buyer_email" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "from_tier" "event_tier" DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "payments" SET "event_title" = "events"."title" FROM "events" WHERE "events"."id" = "payments"."event_id";--> statement-breakpoint
UPDATE "payments" SET "buyer_email" = "users"."email" FROM "users" WHERE "users"."id" = "payments"."host_id";--> statement-breakpoint
-- Until now a Pro order for 30 dollars could only be an upgrade from Standard.
UPDATE "payments" SET "from_tier" = 'standard' WHERE "tier" = 'pro' AND "amount_cents" = 3000;
