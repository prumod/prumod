ALTER TABLE "context_item" ADD COLUMN "written_in_message_id" uuid;--> statement-breakpoint
ALTER TABLE "context_item" ADD COLUMN "sent_with_message_id" uuid;--> statement-breakpoint
ALTER TABLE "assistant_step" ADD COLUMN "applying" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_step" ADD COLUMN "refused_by_guard" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "context_item_sent_with_idx" ON "context_item" ("sent_with_message_id");--> statement-breakpoint
CREATE INDEX "context_item_written_in_idx" ON "context_item" ("written_in_message_id");--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_written_in_message_id_conversation_message_id_fkey" FOREIGN KEY ("written_in_message_id") REFERENCES "conversation_message"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_sent_with_message_id_conversation_message_id_fkey" FOREIGN KEY ("sent_with_message_id") REFERENCES "conversation_message"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "assistant_step" ADD CONSTRAINT "assistant_step_applying_check" CHECK (NOT "applying" OR "confirmation" IS NOT DISTINCT FROM 'confirmed');--> statement-breakpoint
ALTER TABLE "assistant_step" ADD CONSTRAINT "assistant_step_refused_by_guard_check" CHECK (NOT "refused_by_guard" OR "outcome" = 'refused');