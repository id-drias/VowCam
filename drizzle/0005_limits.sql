CREATE TABLE "dropped_files" (
	"key" text PRIMARY KEY NOT NULL,
	"remove_after" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "retired_codes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "storage_bytes" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_sessions" ADD COLUMN "has_place" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "media_items" ADD COLUMN "stored_bytes" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "dropped_files_due_idx" ON "dropped_files" USING btree ("remove_after");--> statement-breakpoint
-- Guests used to count when they joined. Now they count once something they sent has arrived.
UPDATE "media_items" SET "stored_bytes" = "size_bytes";--> statement-breakpoint
UPDATE "guest_sessions" SET "has_place" = true WHERE NOT "is_blocked" AND EXISTS (SELECT 1 FROM "media_items" WHERE "media_items"."guest_session_id" = "guest_sessions"."id" AND "media_items"."status" = 'ready');--> statement-breakpoint
UPDATE "events" SET
  "guest_count" = (SELECT count(*) FROM "guest_sessions" WHERE "guest_sessions"."event_id" = "events"."id" AND "guest_sessions"."has_place"),
  "storage_bytes" = (SELECT coalesce(sum("media_items"."stored_bytes"), 0) FROM "media_items" WHERE "media_items"."event_id" = "events"."id" AND "media_items"."status" = 'ready');
