import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// The assistant reads only these columns of two web-owned tables, and has SELECT on nothing else
// (migration 20261210110055_assistant_role). The web app owns the full definitions in
// apps/web/src/shared/modules/access/... and apps/web/src/pages/discovery/modules/assistant/...;
// an app does not import another app's source, so the columns it reads are declared here.
// `session` and `user` come from @prumod/db/schema/auth.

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
