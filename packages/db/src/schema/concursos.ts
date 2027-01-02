import { type SQL, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const entidadeAdjudicanteTable = pgTable(
  "entidade_adjudicante",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nipc: char("nipc", { length: 9 }),
    nipcRaw: text("nipc_raw"),
    nipcFlag: boolean("nipc_flag").notNull(),
    designacao: text("designacao").notNull(),
    designacaoNormalizada: text("designacao_normalizada").notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("entidade_adjudicante_nipc_unique")
      .on(table.nipc)
      .where(sql`${table.nipc} is not null`),
    uniqueIndex("entidade_adjudicante_designacao_sem_nipc_unique")
      .on(table.designacaoNormalizada)
      .where(sql`${table.nipc} is null`),
  ],
);

export const entidadeDesignacaoTable = pgTable(
  "entidade_designacao",
  {
    entidadeId: uuid("entidade_id")
      .notNull()
      .references(() => entidadeAdjudicanteTable.id, { onDelete: "restrict" }),
    designacao: text("designacao").notNull(),
    firstSeenOn: date("first_seen_on").notNull(),
    lastSeenOn: date("last_seen_on").notNull(),
  },
  (table) => [primaryKey({ columns: [table.entidadeId, table.designacao] })],
);

export const concursoTable = pgTable(
  "concurso",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entidadeId: uuid("entidade_id")
      .notNull()
      .references(() => entidadeAdjudicanteTable.id, { onDelete: "restrict" }),
    titulo: text("titulo").notNull(),
    tituloNormalizado: text("titulo_normalizado")
      .generatedAlwaysAs(
        (): SQL =>
          sql`lower(translate("titulo", 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ', 'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'))`,
      )
      .notNull(),
    plataforma: text("plataforma"),
    texto: text("texto").notNull(),
    publicationDate: date("publication_date").notNull(),
    deadline: timestamp("deadline", { withTimezone: true }),
    alterado: boolean("alterado").notNull(),
    intencaoCancelamento: boolean("intencao_cancelamento").notNull(),
    lotesAlterados: boolean("lotes_alterados").notNull(),
    ...timestamps,
  },
  (table) => [
    index("concurso_publication_date_idx").on(table.publicationDate),
    index("concurso_deadline_idx").on(table.deadline),
    index("concurso_titulo_normalizado_trgm_idx").using(
      "gin",
      table.tituloNormalizado.op("gin_trgm_ops"),
    ),
  ],
);

export const anuncioTable = pgTable(
  "anuncio",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    concursoId: uuid("concurso_id")
      .notNull()
      .references(() => concursoTable.id, { onDelete: "restrict" }),
    fonte: text("fonte").notNull(),
    identificacao: text("identificacao").notNull(),
    numero: text("numero"),
    publicationDate: date("publication_date").notNull(),
    link: text("link"),
    collectedAt: timestamp("collected_at", { withTimezone: true }),
    altersAnuncioId: uuid("alters_anuncio_id").references((): AnyPgColumn => anuncioTable.id, {
      onDelete: "restrict",
    }),
    motivo: text("motivo"),
    descricaoAlteracoes: text("descricao_alteracoes"),
    isCurrent: boolean("is_current").notNull(),
  },
  (table) => [
    unique("anuncio_fonte_identificacao_unique").on(table.fonte, table.identificacao),
    uniqueIndex("anuncio_one_current_per_concurso")
      .on(table.concursoId)
      .where(sql`${table.isCurrent}`),
    index("anuncio_concurso_idx").on(table.concursoId),
    check("anuncio_fonte_check", sql`${table.fonte} in ('dr')`),
    check(
      "anuncio_alteracao_fields_check",
      sql`${table.altersAnuncioId} is not null or (${table.motivo} is null and ${table.descricaoAlteracoes} is null)`,
    ),
  ],
);

export const loteTable = pgTable(
  "lote",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    concursoId: uuid("concurso_id")
      .notNull()
      .references(() => concursoTable.id, { onDelete: "restrict" }),
    numero: smallint("numero").notNull(),
    obra: text("obra").notNull(),
    placeKind: text("place_kind").notNull(),
    placeId: text("place_id"),
    distritoCode: text("distrito_code"),
    concelhoCode: text("concelho_code"),
    freguesiaCode: text("freguesia_code"),
    localAnuncio: jsonb("local_anuncio").notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    pointApproximate: boolean("point_approximate").notNull(),
    valorCents: bigint("valor_cents", { mode: "number" }),
    prazoExecucaoDias: integer("prazo_execucao_dias"),
    cpv: char("cpv", { length: 8 }),
    categoriaCpv: text("categoria_cpv"),
    ...timestamps,
  },
  (table) => [
    unique("lote_concurso_numero_unique").on(table.concursoId, table.numero),
    index("lote_point_idx").on(table.latitude, table.longitude),
    check("lote_numero_check", sql`${table.numero} >= 1`),
    check(
      "lote_place_kind_check",
      sql`${table.placeKind} in ('freguesia', 'todoConcelho', 'freguesiaPorIdentificar', 'todoDistrito', 'todoPais', 'variosLocais', 'localizacaoDesconhecida')`,
    ),
    check(
      "lote_place_id_check",
      sql`(${table.placeId} is null) = (${table.placeKind} in ('variosLocais', 'localizacaoDesconhecida'))`,
    ),
    check("lote_point_check", sql`(${table.latitude} is null) = (${table.longitude} is null)`),
    check(
      "lote_point_kind_check",
      sql`${table.latitude} is null or ${table.placeKind} in ('freguesia', 'todoConcelho', 'freguesiaPorIdentificar')`,
    ),
    check("lote_valor_check", sql`${table.valorCents} >= 0`),
    check(
      "lote_categoria_cpv_check",
      sql`${table.categoriaCpv} is null or ${table.categoriaCpv} in ('1', '2', '3', '4', '5')`,
    ),
  ],
);
