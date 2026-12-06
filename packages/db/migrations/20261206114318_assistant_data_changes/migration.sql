CREATE TABLE "assistant_preference" (
	"user_id" text PRIMARY KEY,
	"company_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_preference_mode_check" CHECK ("mode" IN ('confirm', 'off'))
);
--> statement-breakpoint
ALTER TABLE "assistant_step" ADD COLUMN "confirmation" text;--> statement-breakpoint
ALTER TABLE "assistant_step" ADD COLUMN "data_changes" jsonb;--> statement-breakpoint
ALTER TABLE "assistant_preference" ADD CONSTRAINT "assistant_preference_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "assistant_preference" ADD CONSTRAINT "assistant_preference_company_id_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "assistant_step" ADD CONSTRAINT "assistant_step_confirmation_check" CHECK ("confirmation" IS NULL OR "confirmation" IN ('pending', 'confirmed', 'cancelled', 'naoConfirmada'));--> statement-breakpoint
-- A person's assistant mode: the web app reads it, sets it and removes it with the account; the collector and the backup have no grant.
GRANT SELECT, INSERT, UPDATE, DELETE ON "assistant_preference" TO cairn_web;
