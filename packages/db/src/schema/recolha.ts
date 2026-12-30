import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const recolhaTable = pgTable(
  "recolha",
  {
    publicationDate: date("publication_date").primaryKey(),
    lastOutcome: text("last_outcome").notNull(),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }).notNull(),
    empreitadaAnuncios: integer("empreitada_anuncios").notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    check("recolha_last_outcome_check", sql`${table.lastOutcome} in ('ok', 'failed')`),
    check("recolha_empreitada_anuncios_check", sql`${table.empreitadaAnuncios} >= 0`),
  ],
);

export const recolhaItemTable = pgTable(
  "recolha_item",
  {
    fonte: text("fonte").notNull(),
    identificacao: text("identificacao").notNull(),
    publicationDate: date("publication_date")
      .notNull()
      .references(() => recolhaTable.publicationDate, { onDelete: "restrict" }),
    link: text("link").notNull(),
    status: text("status").notNull(),
    attempts: smallint("attempts").notNull(),
    lastError: text("last_error"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull(),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.fonte, table.identificacao] }),
    check("recolha_item_fonte_check", sql`${table.fonte} in ('dr')`),
    check(
      "recolha_item_status_check",
      sql`${table.status} in ('empreitada', 'outroContrato', 'porLer')`,
    ),
    check("recolha_item_attempts_check", sql`${table.attempts} >= 0`),
    index("recolha_item_por_ler_idx")
      .on(table.publicationDate)
      .where(sql`${table.status} = 'porLer'`),
    index("recolha_item_empreitada_idx")
      .on(table.publicationDate)
      .where(sql`${table.status} = 'empreitada'`),
  ],
);
