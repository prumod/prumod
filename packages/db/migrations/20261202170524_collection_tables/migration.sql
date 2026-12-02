CREATE TABLE "anuncio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"concurso_id" uuid NOT NULL,
	"fonte" text NOT NULL,
	"identificacao" text NOT NULL,
	"numero" text,
	"publication_date" date NOT NULL,
	"link" text,
	"collected_at" timestamp with time zone,
	"alters_anuncio_id" uuid,
	"motivo" text,
	"descricao_alteracoes" text,
	"is_current" boolean NOT NULL,
	CONSTRAINT "anuncio_fonte_identificacao_unique" UNIQUE("fonte","identificacao"),
	CONSTRAINT "anuncio_fonte_check" CHECK ("fonte" in ('dr')),
	CONSTRAINT "anuncio_alteracao_fields_check" CHECK ("alters_anuncio_id" is not null or ("motivo" is null and "descricao_alteracoes" is null))
);
--> statement-breakpoint
CREATE TABLE "concurso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"entidade_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"plataforma" text,
	"texto" text NOT NULL,
	"publication_date" date NOT NULL,
	"deadline" timestamp with time zone,
	"alterado" boolean NOT NULL,
	"intencao_cancelamento" boolean NOT NULL,
	"lotes_alterados" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entidade_adjudicante" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"nipc" char(9),
	"nipc_raw" text,
	"nipc_flag" boolean NOT NULL,
	"designacao" text NOT NULL,
	"designacao_normalizada" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entidade_designacao" (
	"entidade_id" uuid,
	"designacao" text,
	"first_seen_on" date NOT NULL,
	"last_seen_on" date NOT NULL,
	CONSTRAINT "entidade_designacao_pkey" PRIMARY KEY("entidade_id","designacao")
);
--> statement-breakpoint
CREATE TABLE "lote" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"concurso_id" uuid NOT NULL,
	"numero" smallint NOT NULL,
	"obra" text NOT NULL,
	"place_kind" text NOT NULL,
	"place_id" text,
	"distrito_code" text,
	"concelho_code" text,
	"freguesia_code" text,
	"local_anuncio" jsonb NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"point_approximate" boolean NOT NULL,
	"valor_cents" bigint,
	"prazo_execucao_dias" integer,
	"cpv" char(8),
	"categoria_cpv" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lote_concurso_numero_unique" UNIQUE("concurso_id","numero"),
	CONSTRAINT "lote_numero_check" CHECK ("numero" >= 1),
	CONSTRAINT "lote_place_kind_check" CHECK ("place_kind" in ('freguesia', 'todoConcelho', 'freguesiaPorIdentificar', 'todoDistrito', 'todoPais', 'variosLocais', 'localizacaoDesconhecida')),
	CONSTRAINT "lote_place_id_check" CHECK (("place_id" is null) = ("place_kind" in ('variosLocais', 'localizacaoDesconhecida'))),
	CONSTRAINT "lote_point_check" CHECK (("latitude" is null) = ("longitude" is null)),
	CONSTRAINT "lote_point_kind_check" CHECK ("latitude" is null or "place_kind" in ('freguesia', 'todoConcelho', 'freguesiaPorIdentificar')),
	CONSTRAINT "lote_valor_check" CHECK ("valor_cents" >= 0),
	CONSTRAINT "lote_categoria_cpv_check" CHECK ("categoria_cpv" is null or "categoria_cpv" in ('1', '2', '3', '4', '5'))
);
--> statement-breakpoint
CREATE TABLE "recolha_item" (
	"fonte" text,
	"identificacao" text,
	"publication_date" date NOT NULL,
	"link" text NOT NULL,
	"status" text NOT NULL,
	"attempts" smallint NOT NULL,
	"last_error" text,
	"first_seen_at" timestamp with time zone NOT NULL,
	"last_attempt_at" timestamp with time zone NOT NULL,
	CONSTRAINT "recolha_item_pkey" PRIMARY KEY("fonte","identificacao"),
	CONSTRAINT "recolha_item_fonte_check" CHECK ("fonte" in ('dr')),
	CONSTRAINT "recolha_item_status_check" CHECK ("status" in ('empreitada', 'outroContrato', 'porLer')),
	CONSTRAINT "recolha_item_attempts_check" CHECK ("attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "recolha" (
	"publication_date" date PRIMARY KEY,
	"last_outcome" text NOT NULL,
	"last_run_at" timestamp with time zone NOT NULL,
	"empreitada_anuncios" integer NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "recolha_last_outcome_check" CHECK ("last_outcome" in ('ok', 'failed')),
	CONSTRAINT "recolha_empreitada_anuncios_check" CHECK ("empreitada_anuncios" >= 0)
);
--> statement-breakpoint
CREATE TABLE "cpv_table_state" (
	"id" integer PRIMARY KEY,
	"table_hash" text NOT NULL,
	"applied_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cpv_table_state_one_row" CHECK ("id" = 1)
);
--> statement-breakpoint
CREATE TABLE "feed_cursor" (
	"feed_url" text PRIMARY KEY,
	"etag" text,
	"last_modified" text,
	"feed_date" date NOT NULL,
	"checked_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "anuncio_one_current_per_concurso" ON "anuncio" ("concurso_id") WHERE "is_current";--> statement-breakpoint
CREATE INDEX "anuncio_concurso_idx" ON "anuncio" ("concurso_id");--> statement-breakpoint
CREATE INDEX "concurso_publication_date_idx" ON "concurso" ("publication_date");--> statement-breakpoint
CREATE INDEX "concurso_deadline_idx" ON "concurso" ("deadline");--> statement-breakpoint
CREATE UNIQUE INDEX "entidade_adjudicante_nipc_unique" ON "entidade_adjudicante" ("nipc") WHERE "nipc" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "entidade_adjudicante_designacao_sem_nipc_unique" ON "entidade_adjudicante" ("designacao_normalizada") WHERE "nipc" is null;--> statement-breakpoint
CREATE INDEX "lote_point_idx" ON "lote" ("latitude","longitude");--> statement-breakpoint
CREATE INDEX "recolha_item_por_ler_idx" ON "recolha_item" ("publication_date") WHERE "status" = 'porLer';--> statement-breakpoint
ALTER TABLE "anuncio" ADD CONSTRAINT "anuncio_concurso_id_concurso_id_fkey" FOREIGN KEY ("concurso_id") REFERENCES "concurso"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "anuncio" ADD CONSTRAINT "anuncio_alters_anuncio_id_anuncio_id_fkey" FOREIGN KEY ("alters_anuncio_id") REFERENCES "anuncio"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "concurso" ADD CONSTRAINT "concurso_entidade_id_entidade_adjudicante_id_fkey" FOREIGN KEY ("entidade_id") REFERENCES "entidade_adjudicante"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "entidade_designacao" ADD CONSTRAINT "entidade_designacao_entidade_id_entidade_adjudicante_id_fkey" FOREIGN KEY ("entidade_id") REFERENCES "entidade_adjudicante"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "lote" ADD CONSTRAINT "lote_concurso_id_concurso_id_fkey" FOREIGN KEY ("concurso_id") REFERENCES "concurso"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "recolha_item" ADD CONSTRAINT "recolha_item_publication_date_recolha_publication_date_fkey" FOREIGN KEY ("publication_date") REFERENCES "recolha"("publication_date") ON DELETE RESTRICT;