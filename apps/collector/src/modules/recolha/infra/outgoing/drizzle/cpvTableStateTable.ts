import { sql } from "drizzle-orm";
import { check, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const cpvTableStateTable = pgTable(
  "cpv_table_state",
  {
    id: integer("id").primaryKey(),
    tableHash: text("table_hash").notNull(),
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull(),
  },
  (table) => [check("cpv_table_state_one_row", sql`${table.id} = 1`)],
);
