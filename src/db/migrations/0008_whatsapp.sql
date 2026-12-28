-- WhatsApp: the sender's profile name (people can hide their number) and the bot's hand-over mark.
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "display_name" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "bot_paused_at" timestamp with time zone;--> statement-breakpoint
-- Finds a chat again when WhatsApp sends only the person's user id.
CREATE INDEX IF NOT EXISTS "conversations_wa_user_idx" ON "conversations" ("organisation_id","external_thread_id") WHERE channel = 'whatsapp' AND external_thread_id IS NOT NULL;
--> statement-breakpoint
-- WhatsApp message features: quoted replies, reactions, reply buttons and list menus.
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "reply_to_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "reactions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "interactive" jsonb;
