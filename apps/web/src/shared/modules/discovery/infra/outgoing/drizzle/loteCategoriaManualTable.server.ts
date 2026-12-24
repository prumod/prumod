import { sql } from "drizzle-orm";
import { check, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "@prumod/db/schema/auth";
import { loteTable } from "@prumod/db/schema/concursos";
import { companyTable } from "../../../../company/company.server.js";

export const loteCategoriaManualTable = pgTable(
  "lote_categoria_manual",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => companyTable.id, { onDelete: "cascade" }),
    loteId: uuid("lote_id")
      .notNull()
      .references(() => loteTable.id, { onDelete: "restrict" }),
    categoria: text("categoria").notNull(),
    setByUserId: text("set_by_user_id").references(() => user.id, { onDelete: "set null" }),
    setByActor: text("set_by_actor").notNull(),
    setAt: timestamp("set_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.companyId, table.loteId] }),
    check(
      "lote_categoria_manual_categoria_check",
      sql`${table.categoria} IN ('1', '2', '3', '4', '5')`,
    ),
    check("lote_categoria_manual_actor_check", sql`${table.setByActor} IN ('person', 'assistant')`),
  ],
);
