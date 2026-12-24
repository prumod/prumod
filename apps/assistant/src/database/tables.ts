import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const userAccessTable = pgTable("user_access", {
  userId: text("user_id").primaryKey(),
  status: text("status").notNull(),
  companyId: uuid("company_id"),
});

export const conversationTable = pgTable("conversation", {
  id: uuid("id").primaryKey(),
  companyId: uuid("company_id").notNull(),
  ownerUserId: text("owner_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});
