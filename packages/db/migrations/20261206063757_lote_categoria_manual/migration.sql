CREATE TABLE "lote_categoria_manual" (
	"company_id" uuid,
	"lote_id" uuid,
	"categoria" text NOT NULL,
	"set_by_user_id" text,
	"set_by_actor" text NOT NULL,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lote_categoria_manual_pkey" PRIMARY KEY("company_id","lote_id"),
	CONSTRAINT "lote_categoria_manual_categoria_check" CHECK ("categoria" IN ('1', '2', '3', '4', '5')),
	CONSTRAINT "lote_categoria_manual_actor_check" CHECK ("set_by_actor" IN ('person', 'assistant'))
);
--> statement-breakpoint
ALTER TABLE "lote_categoria_manual" ADD CONSTRAINT "lote_categoria_manual_company_id_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lote_categoria_manual" ADD CONSTRAINT "lote_categoria_manual_lote_id_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "lote_categoria_manual" ADD CONSTRAINT "lote_categoria_manual_set_by_user_id_user_id_fkey" FOREIGN KEY ("set_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- One company's manual categoria: the web app sets it and «Repor categoria do CPV» deletes it; the collector and the backup have no grant.
GRANT SELECT, INSERT, UPDATE, DELETE ON "lote_categoria_manual" TO cairn_web;
