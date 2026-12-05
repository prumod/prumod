import { sql } from "drizzle-orm";
import { check, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * One row: the hash of the CPV table the stored `categoria_cpv` values come from. A changed hash
 * makes the next run recompute them (design #205); the recompute arrives with the complete recolha.
 */
export const cpvTableStateTable = pgTable(
  "cpv_table_state",
  {
    id: integer("id").primaryKey(),
    tableHash: text("table_hash").notNull(),
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull(),
  },
  (table) => [check("cpv_table_state_one_row", sql`${table.id} = 1`)],
);
