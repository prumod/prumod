import { isNotNull, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "@prumod/db/schema/auth";
import { companyTable } from "../../../../../../../shared/modules/company/company.server.js";

/**
 * One conversation per person in a company (design «Data model», Person-private).
 * Account removal sets owner_user_id to null: the conversation stays with the company without
 * its author, and no one can load it (D18: «a removed account keeps its data, author
 * anonymised»). The text the person wrote, the turn input and the model messages stay.
 */
export const conversationTable = pgTable(
  "conversation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companyTable.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("conversation_company_owner_unique")
      .on(table.companyId, table.ownerUserId)
      .where(isNotNull(table.ownerUserId)),
  ],
);

/**
 * One message sent by the person; unique (conversation_id, position) enforces one request at a
 * time per conversation across tabs and double-clicks (audit A3).
 */
export const conversationMessageTable = pgTable(
  "conversation_message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversationTable.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    kind: text("kind").notNull().default("request"),
    text: text("text").notNull(),
    viewAtSend: jsonb("view_at_send").notNull(),
    turnInput: text("turn_input").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("conversation_message_position_unique").on(table.conversationId, table.position),
    check("conversation_message_position_positive", sql`${table.position} >= 1`),
    check("conversation_message_kind_check", sql`${table.kind} IN ('request', 'comment')`),
  ],
);

/**
 * The summary of the older part of a conversation (design «Model input», Compaction): one row
 * per conversation, stored with the last message it covers. Deleting that message (Reverter,
 * «Nova conversa») cascades to the row, so no summary outlives a message it covers.
 */
export const conversationSummaryTable = pgTable(
  "conversation_summary",
  {
    conversationId: uuid("conversation_id")
      .primaryKey()
      .references(() => conversationTable.id, { onDelete: "cascade" }),
    messageId: uuid("message_id")
      .notNull()
      .references(() => conversationMessageTable.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("conversation_summary_message_unique").on(table.messageId)],
);

/** One assistant run for a message, storing its Prumod-format model messages and reply. */
export const assistantRunTable = pgTable(
  "assistant_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => conversationMessageTable.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(1),
    modelMessages: jsonb("model_messages").notNull(),
    outcome: text("outcome").notNull(),
    reply: text("reply").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assistant_run_message_position_unique").on(table.messageId, table.position),
    check("assistant_run_position_positive", sql`${table.position} >= 1`),
    check(
      "assistant_run_outcome_check",
      sql`${table.outcome} IN ('completed', 'awaitingConfirmation', 'unavailable')`,
    ),
  ],
);

/** Executed or refused action steps recorded by GuardedTools during a run. */
export const assistantStepTable = pgTable(
  "assistant_step",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => assistantRunTable.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    action: text("action").notNull(),
    kind: text("kind").notNull(),
    input: jsonb("input").notNull(),
    outcome: text("outcome").notNull(),
    reason: text("reason"),
    effect: text("effect").notNull(),
    /** Only a data change has one: pending, confirmed, cancelled or naoConfirmada. */
    confirmation: text("confirmation"),
    /**
     * A confirmed change whose write may not have finished (`applying` in the code): the person's
     * answer and the planned outcome are stored, and the write's outcome replaces them. It is a
     * column of its own because adding a value to `assistant_step_confirmation_check` would drop
     * and recreate that check in this release.
     */
    applying: boolean("applying").notNull().default(false),
    /**
     * A call a guard refused before it reached its action (a limit, an unknown action or input it
     * could not read): it took one of the message's 10 slots, and ran nothing.
     */
    refusedByGuard: boolean("refused_by_guard").notNull().default(false),
    /** The `DataChange`s of a data step, in Prumod's format; null for the other kinds. */
    dataChanges: jsonb("data_changes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assistant_step_run_position_unique").on(table.runId, table.position),
    index("assistant_step_run_idx").on(table.runId),
    check("assistant_step_position_positive", sql`${table.position} >= 1`),
    check(
      "assistant_step_confirmation_check",
      sql`${table.confirmation} IS NULL OR ${table.confirmation} IN ('pending', 'confirmed', 'cancelled', 'naoConfirmada')`,
    ),
    // NULL is not confirmed: an applying step with no confirmation fails the check, not passes it.
    check(
      "assistant_step_applying_check",
      sql`NOT ${table.applying} OR ${table.confirmation} IS NOT DISTINCT FROM 'confirmed'`,
    ),
    check(
      "assistant_step_refused_by_guard_check",
      sql`NOT ${table.refusedByGuard} OR ${table.outcome} = 'refused'`,
    ),
    check("assistant_step_kind_check", sql`${table.kind} IN ('read', 'view', 'context', 'data')`),
    check(
      "assistant_step_outcome_check",
      sql`${table.outcome} IN ('applied', 'limited', 'refused', 'awaitingConfirmation')`,
    ),
  ],
);

/**
 * Daily assistant request count per person (Europe/Lisbon day; design Q9), and the claim of the
 * person's one request in flight (`in_flight_until`; null or past means free).
 */
export const assistantUsageTable = pgTable(
  "assistant_usage",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => companyTable.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    requests: smallint("requests").notNull().default(0),
    inFlightUntil: timestamp("in_flight_until", { withTimezone: true }),
  },
  (table) => [check("assistant_usage_requests_non_negative", sql`${table.requests} >= 0`)],
);
