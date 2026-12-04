import { and, asc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "@prumod/db";
import { z } from "zod";
import type {
  ActionInputPayload,
  ActionKind,
  RefusalReason,
  StepOutcome,
} from "../../../shared/actions/actions.js";
import { discoverySearchSchema } from "../../discovery/discovery.js";
import type {
  ConversationRepository,
  RequestClaim,
  SaveTurnRecord,
} from "../useCases/conversation.repository.js";
import {
  ConversationPositionConflictError,
  type AssistantModelMessage,
  type ConversationHistory,
  type HistoryMessage,
  type HistoryRun,
  type LoadedConversation,
  type StoredAssistantRun,
  type StoredAssistantStep,
  type StoredConversationMessage,
  type StoredStepSummary,
} from "../useCases/conversation.types.js";
import {
  assistantRunTable,
  assistantStepTable,
  assistantUsageTable,
  conversationMessageTable,
  conversationTable,
} from "./conversationTable.server.js";

const jsonValueSchema: z.ZodType<ActionInputPayload[string]> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const jsonPayloadSchema: z.ZodType<ActionInputPayload> = z.record(z.string(), jsonValueSchema);

const modelMessageSchema: z.ZodType<AssistantModelMessage> = z.union([
  z.object({ role: z.literal("user"), content: z.string() }),
  z.object({
    role: z.literal("assistant"),
    content: z.string(),
    toolCalls: z
      .array(
        z.object({
          toolCallId: z.string(),
          toolName: z.string(),
          input: jsonPayloadSchema,
        }),
      )
      .optional(),
  }),
  z.object({
    role: z.literal("tool"),
    toolCallId: z.string(),
    toolName: z.string(),
    result: jsonPayloadSchema,
  }),
]);

const modelMessagesSchema = z.array(modelMessageSchema);

const actionKindSchema = z.enum(["read", "view", "context", "data"]);
const stepOutcomeSchema = z.enum(["applied", "limited", "refused", "awaitingConfirmation"]);
const runOutcomeSchema = z.enum(["completed", "awaitingConfirmation", "unavailable"]);
const messageKindSchema = z.enum(["request", "comment"]);

const refusalReasonSchema = z.enum([
  "outsideRadius",
  "notListed",
  "comparisonSize",
  "dataChangesOff",
  "notFound",
  "ambiguous",
  "excerptNotInField",
  "nothingToChange",
  "invalidInput",
  "actionLimit",
]);

const pgErrorSchema = z.object({
  code: z.string().optional(),
  constraint: z.string().optional(),
  message: z.string().optional(),
});

function isPositionConflictError(error: Error): boolean {
  const candidates = [error, error.cause];

  for (const candidate of candidates) {
    const parsed = pgErrorSchema.safeParse(candidate);

    if (!parsed.success) continue;

    if (parsed.data.code === "23505") return true;

    const text = `${parsed.data.constraint ?? ""} ${parsed.data.message ?? ""}`;

    if (
      text.includes("conversation_message_position_unique") ||
      text.includes("conversation_company_owner_unique") ||
      text.includes("duplicate key value violates unique constraint")
    ) {
      return true;
    }
  }

  return false;
}

function stepSummaryOf(row: {
  id: string;
  position: number;
  action: string;
  kind: string;
  outcome: string;
  reason: string | null;
  effect: string;
}): StoredStepSummary {
  const kind: ActionKind = actionKindSchema.parse(row.kind);
  const outcome: StepOutcome = stepOutcomeSchema.parse(row.outcome);

  const reason: RefusalReason | undefined =
    row.reason === null ? undefined : refusalReasonSchema.parse(row.reason);

  return {
    id: row.id,
    position: row.position,
    action: row.action,
    kind,
    outcome,
    reason,
    effect: row.effect,
  };
}

/**
 * Drizzle/Neon HTTP ConversationRepository (design «Data model», «Assistant loop»):
 * scopes every query by (companyId, ownerUserId) and commits each turn in one atomic db.batch.
 */
export class DrizzleConversationRepository implements ConversationRepository {
  constructor(private readonly db: Database) {}

  /**
   * The person's conversation, with the usage row, in one request: the statements go in one
   * `db.batch`, because every network round trip counts against the Worker's subrequest limit.
   */
  async load(
    companyId: string,
    ownerUserId: string,
    todayLisbon: string,
  ): Promise<LoadedConversation> {
    const { conversations, messages, runs } = this.ownedBy(companyId, ownerUserId);

    const [usageRows, conversationRows, messageRows, runRows, stepRows] = await this.db.batch([
      this.db
        .select({
          day: sql<string>`to_char(${assistantUsageTable.day}, 'YYYY-MM-DD')`,
          requests: assistantUsageTable.requests,
        })
        .from(assistantUsageTable)
        .where(
          and(
            eq(assistantUsageTable.companyId, companyId),
            eq(assistantUsageTable.userId, ownerUserId),
          ),
        )
        .limit(1),
      this.db
        .select({ id: conversationTable.id })
        .from(conversationTable)
        .where(inArray(conversationTable.id, conversations))
        .limit(1),
      this.db
        .select()
        .from(conversationMessageTable)
        .where(inArray(conversationMessageTable.conversationId, conversations))
        .orderBy(asc(conversationMessageTable.position)),
      this.db
        .select()
        .from(assistantRunTable)
        .where(inArray(assistantRunTable.messageId, messages))
        .orderBy(asc(assistantRunTable.position)),
      this.db
        .select()
        .from(assistantStepTable)
        .where(inArray(assistantStepTable.runId, runs))
        .orderBy(asc(assistantStepTable.position)),
    ]);

    const [usageRow] = usageRows;
    const requests = usageRow !== undefined && usageRow.day === todayLisbon ? usageRow.requests : 0;
    const [conversation] = conversationRows;

    if (!conversation) {
      return {
        conversationId: null,
        messages: [],
        nextPosition: 1,
        usage: { day: todayLisbon, requests },
      };
    }

    const stepsByRun = new Map<string, StoredAssistantStep[]>();

    for (const row of stepRows) {
      const list = stepsByRun.get(row.runId) ?? [];

      list.push({ ...stepSummaryOf(row), input: jsonPayloadSchema.parse(row.input) });
      stepsByRun.set(row.runId, list);
    }

    const runsByMessage = new Map<string, StoredAssistantRun[]>();

    for (const row of runRows) {
      const list = runsByMessage.get(row.messageId) ?? [];

      list.push({
        id: row.id,
        position: row.position,
        modelMessages: modelMessagesSchema.parse(row.modelMessages),
        outcome: runOutcomeSchema.parse(row.outcome),
        reply: row.reply,
        steps: stepsByRun.get(row.id) ?? [],
        createdAt: row.createdAt,
      });
      runsByMessage.set(row.messageId, list);
    }

    const storedMessages: StoredConversationMessage[] = messageRows.map((row) => ({
      id: row.id,
      position: row.position,
      kind: messageKindSchema.parse(row.kind),
      text: row.text,
      viewAtSend: discoverySearchSchema.parse(row.viewAtSend),
      turnInput: row.turnInput,
      createdAt: row.createdAt,
      runs: runsByMessage.get(row.id) ?? [],
    }));

    const last = storedMessages[storedMessages.length - 1];

    return {
      conversationId: conversation.id,
      messages: storedMessages,
      nextPosition: last === undefined ? 1 : last.position + 1,
      usage: { day: todayLisbon, requests },
    };
  }

  /**
   * What the panel shows, in one request and without the columns it never reads: the model
   * messages, the turn input, the view at send and each step's input.
   */
  async history(companyId: string, ownerUserId: string): Promise<ConversationHistory> {
    const { conversations, messages, runs } = this.ownedBy(companyId, ownerUserId);

    const [messageRows, runRows, stepRows] = await this.db.batch([
      this.db
        .select({
          id: conversationMessageTable.id,
          position: conversationMessageTable.position,
          kind: conversationMessageTable.kind,
          text: conversationMessageTable.text,
          createdAt: conversationMessageTable.createdAt,
        })
        .from(conversationMessageTable)
        .where(inArray(conversationMessageTable.conversationId, conversations))
        .orderBy(asc(conversationMessageTable.position)),
      this.db
        .select({
          id: assistantRunTable.id,
          messageId: assistantRunTable.messageId,
          position: assistantRunTable.position,
          outcome: assistantRunTable.outcome,
          reply: assistantRunTable.reply,
          createdAt: assistantRunTable.createdAt,
        })
        .from(assistantRunTable)
        .where(inArray(assistantRunTable.messageId, messages))
        .orderBy(asc(assistantRunTable.position)),
      this.db
        .select({
          id: assistantStepTable.id,
          runId: assistantStepTable.runId,
          position: assistantStepTable.position,
          action: assistantStepTable.action,
          kind: assistantStepTable.kind,
          outcome: assistantStepTable.outcome,
          reason: assistantStepTable.reason,
          effect: assistantStepTable.effect,
        })
        .from(assistantStepTable)
        .where(inArray(assistantStepTable.runId, runs))
        .orderBy(asc(assistantStepTable.position)),
    ]);

    const stepsByRun = new Map<string, StoredStepSummary[]>();

    for (const row of stepRows) {
      const list = stepsByRun.get(row.runId) ?? [];

      list.push(stepSummaryOf(row));
      stepsByRun.set(row.runId, list);
    }

    const runsByMessage = new Map<string, HistoryRun[]>();

    for (const row of runRows) {
      const list = runsByMessage.get(row.messageId) ?? [];

      list.push({
        id: row.id,
        position: row.position,
        outcome: runOutcomeSchema.parse(row.outcome),
        reply: row.reply,
        steps: stepsByRun.get(row.id) ?? [],
        createdAt: row.createdAt,
      });
      runsByMessage.set(row.messageId, list);
    }

    const history: HistoryMessage[] = messageRows.map((row) => ({
      id: row.id,
      position: row.position,
      kind: messageKindSchema.parse(row.kind),
      text: row.text,
      createdAt: row.createdAt,
      runs: runsByMessage.get(row.id) ?? [],
    }));

    const last = history[history.length - 1];

    return { messages: history, nextPosition: last === undefined ? 1 : last.position + 1 };
  }

  /**
   * The person's rows as subqueries, so each batched statement reads its table alone and still
   * stays inside the (company, owner) scope.
   */
  private ownedBy(companyId: string, ownerUserId: string) {
    const conversations = this.db
      .select({ id: conversationTable.id })
      .from(conversationTable)
      .where(
        and(
          eq(conversationTable.companyId, companyId),
          eq(conversationTable.ownerUserId, ownerUserId),
        ),
      );

    const messages = this.db
      .select({ id: conversationMessageTable.id })
      .from(conversationMessageTable)
      .where(inArray(conversationMessageTable.conversationId, conversations));

    const runs = this.db
      .select({ id: assistantRunTable.id })
      .from(assistantRunTable)
      .where(inArray(assistantRunTable.messageId, messages));

    return { conversations, messages, runs };
  }

  async claimRequest(claim: RequestClaim): Promise<boolean> {
    const claimed = await this.db
      .insert(assistantUsageTable)
      .values({
        companyId: claim.companyId,
        userId: claim.ownerUserId,
        day: claim.usageDay,
        requests: 0,
        inFlightUntil: claim.until,
      })
      .onConflictDoUpdate({
        target: assistantUsageTable.userId,
        set: { inFlightUntil: claim.until },
        setWhere: or(
          isNull(assistantUsageTable.inFlightUntil),
          lte(assistantUsageTable.inFlightUntil, claim.now),
        ),
      })
      .returning({ userId: assistantUsageTable.userId });

    return claimed.length === 1;
  }

  async releaseRequest(companyId: string, ownerUserId: string, until: Date): Promise<void> {
    await this.db
      .update(assistantUsageTable)
      .set({ inFlightUntil: null })
      .where(
        and(
          eq(assistantUsageTable.companyId, companyId),
          eq(assistantUsageTable.userId, ownerUserId),
          eq(assistantUsageTable.inFlightUntil, until),
        ),
      );
  }

  async saveTurn(turn: SaveTurnRecord): Promise<void> {
    const firstStatement = turn.createConversation
      ? this.db.insert(conversationTable).values({
          id: turn.conversationId,
          companyId: turn.companyId,
          ownerUserId: turn.ownerUserId,
          createdAt: turn.message.createdAt,
          updatedAt: turn.message.createdAt,
        })
      : this.db
          .update(conversationTable)
          .set({ updatedAt: turn.message.createdAt })
          .where(
            and(
              eq(conversationTable.id, turn.conversationId),
              eq(conversationTable.companyId, turn.companyId),
              eq(conversationTable.ownerUserId, turn.ownerUserId),
            ),
          );

    const insertMessage = this.db.insert(conversationMessageTable).values({
      id: turn.message.id,
      conversationId: turn.conversationId,
      position: turn.message.position,
      kind: turn.message.kind,
      text: turn.message.text,
      viewAtSend: turn.message.viewAtSend,
      turnInput: turn.message.turnInput,
      createdAt: turn.message.createdAt,
    });

    const insertRun = this.db.insert(assistantRunTable).values({
      id: turn.run.id,
      messageId: turn.message.id,
      position: turn.run.position,
      modelMessages: turn.run.modelMessages,
      outcome: turn.run.outcome,
      reply: turn.run.reply,
      createdAt: turn.run.createdAt,
    });

    const upsertUsage = this.db
      .insert(assistantUsageTable)
      .values({
        companyId: turn.companyId,
        userId: turn.ownerUserId,
        day: turn.usageDay,
        requests: 1,
      })
      .onConflictDoUpdate({
        target: assistantUsageTable.userId,
        set: {
          companyId: turn.companyId,
          day: turn.usageDay,
          inFlightUntil: null,
          requests: sql`CASE WHEN ${assistantUsageTable.day} = ${turn.usageDay}::date THEN ${assistantUsageTable.requests} + 1 ELSE 1 END`,
        },
      });

    try {
      if (turn.steps.length === 0) {
        await this.db.batch([firstStatement, insertMessage, insertRun, upsertUsage]);

        return;
      }

      const insertSteps = this.db.insert(assistantStepTable).values(
        turn.steps.map((step) => ({
          id: step.id,
          runId: turn.run.id,
          position: step.position,
          action: step.action,
          kind: step.kind,
          input: step.input,
          outcome: step.outcome,
          reason: step.reason ?? null,
          effect: step.effect,
          createdAt: turn.run.createdAt,
        })),
      );

      await this.db.batch([firstStatement, insertMessage, insertRun, insertSteps, upsertUsage]);
    } catch (error) {
      if (error instanceof Error && isPositionConflictError(error)) {
        throw new ConversationPositionConflictError();
      }

      throw error;
    }
  }
}
