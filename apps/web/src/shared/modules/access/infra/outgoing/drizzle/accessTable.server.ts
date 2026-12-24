import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "@prumod/db/schema/auth";
import { companyTable } from "../../../../company/company.server.js";

export const accessTable = pgTable(
  "user_access",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    administrator: boolean("administrator").notNull().default(false),
    approved: boolean("approved").notNull().default(false),
    status: text("status").notNull().default("pending"),
    companyId: uuid("company_id").references(() => companyTable.id, { onDelete: "restrict" }),
  },
  (table) => [
    check("user_access_status_check", sql`${table.status} in ('pending', 'approved', 'revoked')`),
    uniqueIndex("user_access_one_administrator")
      .on(table.administrator)
      .where(sql`${table.administrator}`),
  ],
);
