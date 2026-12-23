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
    confirmation: text("confirmation"),
    applying: boolean("applying").notNull().default(false),
    refusedByGuard: boolean("refused_by_guard").notNull().default(false),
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
