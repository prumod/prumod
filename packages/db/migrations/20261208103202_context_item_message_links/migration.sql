ALTER TABLE "context_item" ADD COLUMN "written_in_message_id" uuid;--> statement-breakpoint
ALTER TABLE "context_item" ADD COLUMN "sent_with_message_id" uuid;--> statement-breakpoint
CREATE INDEX "context_item_sent_with_idx" ON "context_item" ("sent_with_message_id");--> statement-breakpoint
CREATE INDEX "context_item_written_in_idx" ON "context_item" ("written_in_message_id");--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_written_in_message_id_conversation_message_id_fkey" FOREIGN KEY ("written_in_message_id") REFERENCES "conversation_message"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_sent_with_message_id_conversation_message_id_fkey" FOREIGN KEY ("sent_with_message_id") REFERENCES "conversation_message"("id") ON DELETE SET NULL;