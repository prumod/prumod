CREATE TABLE "context_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"company_id" uuid NOT NULL,
	"owner_user_id" text,
	"kind" text NOT NULL,
	"author" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "context_item_kind_check" CHECK ("kind" IN ('comment', 'citation')),
	CONSTRAINT "context_item_author_check" CHECK ("author" IN ('person', 'assistant')),
	CONSTRAINT "context_item_text_length_check" CHECK (char_length("text") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "context_item_target" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"item_id" uuid NOT NULL,
	"lote_id" uuid,
	"place_id" text,
	CONSTRAINT "context_item_target_item_lote_unique" UNIQUE("item_id","lote_id"),
	CONSTRAINT "context_item_target_item_place_unique" UNIQUE("item_id","place_id"),
	CONSTRAINT "context_item_target_one_of_check" CHECK (("lote_id" IS NULL) <> ("place_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX "context_item_owner_idx" ON "context_item" ("company_id","owner_user_id");--> statement-breakpoint
CREATE INDEX "context_item_target_lote_idx" ON "context_item_target" ("lote_id");--> statement-breakpoint
CREATE INDEX "context_item_target_place_idx" ON "context_item_target" ("place_id");--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_company_id_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_owner_user_id_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "context_item_target" ADD CONSTRAINT "context_item_target_item_id_context_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "context_item"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "context_item_target" ADD CONSTRAINT "context_item_target_lote_id_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT;
--> statement-breakpoint
-- Person-private: the web role reads, writes and deletes a person's unsent comments.
GRANT SELECT, INSERT, UPDATE, DELETE ON "context_item", "context_item_target" TO cairn_web;
