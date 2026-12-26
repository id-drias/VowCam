ALTER TABLE "events" ADD COLUMN "last_file_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "consented_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "terms_version" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "buyer_country" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "confirmation_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "withdrawn_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "withdrawn_name" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "withdrawal_email" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "withdrawal_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "refund_due" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "used_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "bought_nothing" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "owner_told_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "owner_reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "mail_claimed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "payments_host_idx" ON "payments" USING btree ("host_id");--> statement-breakpoint
-- Orders from before have no confirmation to send, and events with photos count as used.
UPDATE "payments" SET "confirmation_sent_at" = "paid_at" WHERE "paid_at" IS NOT NULL;--> statement-breakpoint
-- Nobody noted whether events that are gone had been used, so a person looks at those.
UPDATE "payments" SET "used_at" = "paid_at" WHERE "event_id" IS NULL;--> statement-breakpoint
UPDATE "events" SET "last_file_at" = (SELECT max("media_items"."ready_at") FROM "media_items" WHERE "media_items"."event_id" = "events"."id");
