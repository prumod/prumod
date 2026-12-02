import { sql } from "drizzle-orm";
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

// Public collection data (design #233): the collector writes it, the web app reads it. Keys are
// uuids the code generates; the defaults are only a fallback. Foreign keys RESTRICT, and no
// repository deletes, so a collection never removes a concurso, anúncio or lote.

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

/** The public body that opens a concurso, identified by its NIPC (design #209). */
export const entidadeAdjudicanteTable = pgTable(
  "entidade_adjudicante",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Nine digits, spaces and «PT» stripped; null when missing or malformed.
    nipc: char("nipc", { length: 9 }),
    nipcRaw: text("nipc_raw"),
    // Missing, malformed or failing the mod-11 check.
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

/** Every designação an entidade has published under, with the dates it was seen. */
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
    plataforma: text("plataforma"),
    // The current anúncio's text without section 28 (design #182).
    texto: text("texto").notNull(),
    // The earliest known anúncio's date (Lisbon).
    publicationDate: date("publication_date").notNull(),
    // Null is «Prazo de entrega não indicado no anúncio».
    deadline: timestamp("deadline", { withTimezone: true }),
    alterado: boolean("alterado").notNull(),
    intencaoCancelamento: boolean("intencao_cancelamento").notNull(),
    lotesAlterados: boolean("lotes_alterados").notNull(),
    ...timestamps,
  },
  (table) => [
    index("concurso_publication_date_idx").on(table.publicationDate),
    index("concurso_deadline_idx").on(table.deadline),
  ],
);

/** The provenance of a concurso: one row per anúncio, header-only for an altered unknown one. */
export const anuncioTable = pgTable(
  "anuncio",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    concursoId: uuid("concurso_id")
      .notNull()
      .references(() => concursoTable.id, { onDelete: "restrict" }),
    fonte: text("fonte").notNull(),
    // The IdIncm for «dr»: with fonte, the idempotency key of a collection.
    identificacao: text("identificacao").notNull(),
    numero: text("numero"),
    publicationDate: date("publication_date").notNull(),
    // Null for an anúncio known only from an alteração's header.
    link: text("link"),
    collectedAt: timestamp("collected_at", { withTimezone: true }),
    altersAnuncioId: uuid("alters_anuncio_id").references((): AnyPgColumn => anuncioTable.id, {
      onDelete: "restrict",
    }),
    motivo: text("motivo"),
    descricaoAlteracoes: text("descricao_alteracoes"),
    // The chain head: the anúncio no other anúncio alters.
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
    // The k of «LOT-000k»; 1 for the implicit lote of a concurso without lotes.
    numero: smallint("numero").notNull(),
    obra: text("obra").notNull(),
    placeKind: text("place_kind").notNull(),
    // The leaf PlaceId; null exactly for the two ⚠ kinds.
    placeId: text("place_id"),
    distritoCode: text("distrito_code"),
    concelhoCode: text("concelho_code"),
    freguesiaCode: text("freguesia_code"),
    // Section 9 as printed, parsed by Zod in the repository.
    localAnuncio: jsonb("local_anuncio").notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    // The concelho's point stands in for an unknown freguesia («≈»).
    pointApproximate: boolean("point_approximate").notNull(),
    // «Preço base s/IVA» in cents; null is «Valor não indicado no anúncio».
    valorCents: bigint("valor_cents", { mode: "number" }),
    prazoExecucaoDias: integer("prazo_execucao_dias"),
    cpv: char("cpv", { length: 8 }),
    // The annex I categoria id of the CPV table; null is «Por classificar».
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
