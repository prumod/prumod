ALTER TABLE "context_item" ADD COLUMN "concurso_id" uuid;--> statement-breakpoint
ALTER TABLE "context_item" ADD COLUMN "anuncio_id" uuid;--> statement-breakpoint
ALTER TABLE "context_item" ADD COLUMN "lote_id" uuid;--> statement-breakpoint
ALTER TABLE "context_item" ADD COLUMN "field" text;--> statement-breakpoint
ALTER TABLE "context_item" ADD COLUMN "excerpt" text;--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_concurso_id_concurso_id_fkey" FOREIGN KEY ("concurso_id") REFERENCES "concurso"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_anuncio_id_anuncio_id_fkey" FOREIGN KEY ("anuncio_id") REFERENCES "anuncio"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_lote_id_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_field_check" CHECK ("field" IS NULL OR "field" IN ('titulo', 'entidade', 'plataforma', 'texto', 'descricaoAlteracoes', 'obra'));--> statement-breakpoint
ALTER TABLE "context_item" ADD CONSTRAINT "context_item_citation_check" CHECK (("kind" = 'citation' AND "concurso_id" IS NOT NULL AND "anuncio_id" IS NOT NULL
        AND "field" IS NOT NULL AND "excerpt" IS NOT NULL
        AND char_length("excerpt") BETWEEN 1 AND 1000
        AND btrim("excerpt", E'\t\n\x0B\f\r \u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF') <> ''
        AND ("field" = 'obra') = ("lote_id" IS NOT NULL))
        OR ("kind" = 'comment' AND "concurso_id" IS NULL AND "anuncio_id" IS NULL
        AND "lote_id" IS NULL AND "field" IS NULL AND "excerpt" IS NULL));