CREATE TABLE "conversation_summary" (
	"conversation_id" uuid PRIMARY KEY,
	"message_id" uuid NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_summary_message_unique" ON "conversation_summary" ("message_id");--> statement-breakpoint
ALTER TABLE "conversation_summary" ADD CONSTRAINT "conversation_summary_conversation_id_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversation"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "conversation_summary" ADD CONSTRAINT "conversation_summary_message_id_conversation_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "conversation_message"("id") ON DELETE CASCADE;
--> statement-breakpoint
-- Written by a request's batch (upsert); deleted only through the CASCADE of its message.
GRANT SELECT, INSERT, UPDATE ON "conversation_summary" TO cairn_web;
