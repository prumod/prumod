import { date, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** The conditional GET of the feed (design #154): what the last confirmed listing returned. */
export const feedCursorTable = pgTable("feed_cursor", {
  feedUrl: text("feed_url").primaryKey(),
  etag: text("etag"),
  lastModified: text("last_modified"),
  // The day the feed listed then, so an unchanged feed (304) still names its day.
  feedDate: date("feed_date").notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
});
