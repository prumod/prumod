CREATE EXTENSION IF NOT EXISTS "pg_trgm";--> statement-breakpoint
ALTER TABLE "concurso" ADD COLUMN "titulo_normalizado" text GENERATED ALWAYS AS (lower(translate("titulo", 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ', 'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'))) STORED;--> statement-breakpoint
CREATE INDEX "concurso_titulo_normalizado_trgm_idx" ON "concurso" USING gin ("titulo_normalizado" gin_trgm_ops);
