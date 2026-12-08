import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { anuncioTable, concursoTable, loteTable } from "@prumod/db/schema/concursos";
import { user } from "@prumod/db/schema/auth";
import { companyTable } from "../../../../../../../shared/modules/company/company.server.js";
import { conversationMessageTable } from "./conversationTable.server.js";

/**
 * A comment or a citation that a person prepares for the assistant (design «Comments and citations
 * (context)»). It belongs to one person and their company; no one else reads it. Account removal
 * sets owner_user_id to null: the item stays with the company and no one can load it (D18). The
 * text may be empty: «Apagar» asks for confirmation only a comment that has text. A citation's
 * text is its note; its excerpt and origin (concurso, anúncio, field, and lote for the obra) never
 * change.
 */
export const contextItemTable = pgTable(
  "context_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companyTable.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id").references(() => user.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    author: text("author").notNull(),
    text: text("text").notNull(),
    // A citation only: its origin, and the excerpt. Lotes and anúncios are never deleted.
    concursoId: uuid("concurso_id").references(() => concursoTable.id, { onDelete: "restrict" }),
    anuncioId: uuid("anuncio_id").references(() => anuncioTable.id, { onDelete: "restrict" }),
    loteId: uuid("lote_id").references(() => loteTable.id, { onDelete: "restrict" }),
    field: text("field"),
    excerpt: text("excerpt"),
    // The reply that the assistant wrote the item in; Reverter and «Nova conversa» delete it with
    // that message, and an edit clears it. Null for the person's own items.
    writtenInMessageId: uuid("written_in_message_id").references(
      () => conversationMessageTable.id,
      {
        onDelete: "cascade",
      },
    ),
    // The message the item went with; the item is unsent while it is null. Deleting that message
    // makes the item unsent, never deleted: Reverter and «Nova conversa» delete sent items on purpose,
    // in their batch, before they delete the messages (a forgotten delete then keeps the person's item).
    sentWithMessageId: uuid("sent_with_message_id").references(() => conversationMessageTable.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("context_item_owner_idx").on(table.companyId, table.ownerUserId),
    index("context_item_sent_with_idx").on(table.sentWithMessageId),
    index("context_item_written_in_idx").on(table.writtenInMessageId),
    check("context_item_kind_check", sql`${table.kind} IN ('comment', 'citation')`),
    check("context_item_author_check", sql`${table.author} IN ('person', 'assistant')`),
    check("context_item_text_length_check", sql`char_length(${table.text}) <= 2000`),
    check(
      "context_item_field_check",
      sql`${table.field} IS NULL OR ${table.field} IN ('titulo', 'entidade', 'plataforma', 'texto', 'descricaoAlteracoes', 'obra')`,
    ),
    // The excerpt is not only whitespace: btrim removes the characters that String.prototype.trim()
    // removes (isValidExcerpt), listed as E-string escapes: Postgres has no \v, so vertical tab is \x0B.
    check(
      "context_item_citation_check",
      sql`(${table.kind} = 'citation' AND ${table.concursoId} IS NOT NULL AND ${table.anuncioId} IS NOT NULL
        AND ${table.field} IS NOT NULL AND ${table.excerpt} IS NOT NULL
        AND char_length(${table.excerpt}) BETWEEN 1 AND 1000
        AND btrim(${table.excerpt}, E'\\t\\n\\x0B\\f\\r \\u00A0\\u1680\\u2000\\u2001\\u2002\\u2003\\u2004\\u2005\\u2006\\u2007\\u2008\\u2009\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF') <> ''
        AND (${table.field} = 'obra') = (${table.loteId} IS NOT NULL))
        OR (${table.kind} = 'comment' AND ${table.concursoId} IS NULL AND ${table.anuncioId} IS NULL
        AND ${table.loteId} IS NULL AND ${table.field} IS NULL AND ${table.excerpt} IS NULL)`,
    ),
  ],
);

/**
 * The lotes or places a comment refers to, by id: never a copy of their data. Exactly one of
 * lote_id and place_id is set. Lotes are never deleted, so the lote reference restricts.
 */
export const contextItemTargetTable = pgTable(
  "context_item_target",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => contextItemTable.id, { onDelete: "cascade" }),
    loteId: uuid("lote_id").references(() => loteTable.id, { onDelete: "restrict" }),
    placeId: text("place_id"),
  },
  (table) => [
    unique("context_item_target_item_lote_unique").on(table.itemId, table.loteId),
    unique("context_item_target_item_place_unique").on(table.itemId, table.placeId),
    index("context_item_target_lote_idx").on(table.loteId),
    index("context_item_target_place_idx").on(table.placeId),
    check(
      "context_item_target_one_of_check",
      sql`(${table.loteId} IS NULL) <> (${table.placeId} IS NULL)`,
    ),
  ],
);
