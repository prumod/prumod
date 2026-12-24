import { date, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const feedCursorTable = pgTable("feed_cursor", {
  feedUrl: text("feed_url").primaryKey(),
  etag: text("etag"),
  lastModified: text("last_modified"),
  feedDate: date("feed_date").notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
});
