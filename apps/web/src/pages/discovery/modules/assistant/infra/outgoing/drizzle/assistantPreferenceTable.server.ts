import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "@prumod/db/schema/auth";
import { companyTable } from "../../../../../../../shared/modules/company/company.server.js";

/**
 * One row per person who chose a mode; no row means «Confirmar» (design «Data model»). The row
 * goes with the account, since it is a setting of that person alone.
 */
export const assistantPreferenceTable = pgTable(
  "assistant_preference",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companyTable.id, { onDelete: "cascade" }),
    mode: text("mode").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("assistant_preference_mode_check", sql`${table.mode} IN ('confirm', 'off')`)],
);
