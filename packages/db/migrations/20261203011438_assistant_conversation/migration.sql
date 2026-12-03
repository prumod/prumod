CREATE TABLE "assistant_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"message_id" uuid NOT NULL,
	"position" integer DEFAULT 1 NOT NULL,
	"model_messages" jsonb NOT NULL,
	"outcome" text NOT NULL,
	"reply" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_run_position_positive" CHECK ("position" >= 1),
	CONSTRAINT "assistant_run_outcome_check" CHECK ("outcome" IN ('completed', 'awaitingConfirmation', 'unavailable'))
);
--> statement-breakpoint
CREATE TABLE "assistant_step" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"run_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"action" text NOT NULL,
	"kind" text NOT NULL,
	"input" jsonb NOT NULL,
	"outcome" text NOT NULL,
	"reason" text,
	"effect" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_step_position_positive" CHECK ("position" >= 1),
	CONSTRAINT "assistant_step_kind_check" CHECK ("kind" IN ('read', 'view', 'context', 'data')),
	CONSTRAINT "assistant_step_outcome_check" CHECK ("outcome" IN ('applied', 'limited', 'refused', 'awaitingConfirmation'))
);
--> statement-breakpoint
CREATE TABLE "assistant_usage" (
	"company_id" uuid NOT NULL,
	"user_id" text PRIMARY KEY,
	"day" date NOT NULL,
	"requests" smallint DEFAULT 0 NOT NULL,
	"in_flight_until" timestamp with time zone,
	CONSTRAINT "assistant_usage_requests_non_negative" CHECK ("requests" >= 0)
);
--> statement-breakpoint
CREATE TABLE "conversation_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"conversation_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text DEFAULT 'request' NOT NULL,
	"text" text NOT NULL,
	"view_at_send" jsonb NOT NULL,
	"turn_input" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_message_position_positive" CHECK ("position" >= 1),
	CONSTRAINT "conversation_message_kind_check" CHECK ("kind" IN ('request', 'comment'))
);
--> statement-breakpoint
CREATE TABLE "conversation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL,
	"owner_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_run_message_position_unique" ON "assistant_run" ("message_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_step_run_position_unique" ON "assistant_step" ("run_id","position");--> statement-breakpoint
CREATE INDEX "assistant_step_run_idx" ON "assistant_step" ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_message_position_unique" ON "conversation_message" ("conversation_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_company_owner_unique" ON "conversation" ("company_id","owner_user_id") WHERE ("owner_user_id" is not null);--> statement-breakpoint
ALTER TABLE "assistant_run" ADD CONSTRAINT "assistant_run_message_id_conversation_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "conversation_message"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "assistant_step" ADD CONSTRAINT "assistant_step_run_id_assistant_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "assistant_run"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "assistant_usage" ADD CONSTRAINT "assistant_usage_company_id_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "assistant_usage" ADD CONSTRAINT "assistant_usage_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "conversation_message" ADD CONSTRAINT "conversation_message_conversation_id_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversation"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_company_id_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_owner_user_id_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "user"("id") ON DELETE SET NULL;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "conversation", "conversation_message", "assistant_run", "assistant_step", "assistant_usage" TO cairn_web;
