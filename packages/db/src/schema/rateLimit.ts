import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** One fixed-window counter for an incoming request identity. */
export const requestRateLimitTable = pgTable("request_rate_limit", {
  key: text("key").primaryKey(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});
