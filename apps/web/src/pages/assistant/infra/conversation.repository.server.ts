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
  type AssistantRunOutcome,
  type LoadedConversation,
  type StoredAssistantRun,
  type StoredAssistantStep,
  type StoredConversationMessage,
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

/**
 * Drizzle/Neon HTTP ConversationRepository (design «Data model», «Assistant loop»):
 * scopes every query by (companyId, ownerUserId) and commits each turn in one atomic db.batch.
 */
export class DrizzleConversationRepository implements ConversationRepository {
  constructor(private readonly db: Database) {}

  async load(
    companyId: string,
    ownerUserId: string,
    todayLisbon: string,
  ): Promise<LoadedConversation> {
    const [usageRow] = await this.db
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
      .limit(1);

    const requests = usageRow !== undefined && usageRow.day === todayLisbon ? usageRow.requests : 0;

    const [conversation] = await this.db
      .select({ id: conversationTable.id })
      .from(conversationTable)
      .where(
        and(
          eq(conversationTable.companyId, companyId),
          eq(conversationTable.ownerUserId, ownerUserId),
        ),
      )
      .limit(1);

    if (!conversation) {
      return {
        conversationId: null,
        messages: [],
        nextPosition: 1,
        usage: { day: todayLisbon, requests },
      };
    }

    const messageRows = await this.db
      .select()
      .from(conversationMessageTable)
      .where(eq(conversationMessageTable.conversationId, conversation.id))
      .orderBy(asc(conversationMessageTable.position));

    if (messageRows.length === 0) {
      return {
        conversationId: conversation.id,
        messages: [],
        nextPosition: 1,
        usage: { day: todayLisbon, requests },
      };
    }

    const messageIds = messageRows.map((row) => row.id);

    const runRows = await this.db
      .select()
      .from(assistantRunTable)
      .where(inArray(assistantRunTable.messageId, messageIds))
      .orderBy(asc(assistantRunTable.position));

    const runIds = runRows.map((row) => row.id);

    const stepRows =
      runIds.length === 0
        ? []
        : await this.db
            .select()
            .from(assistantStepTable)
            .where(inArray(assistantStepTable.runId, runIds))
            .orderBy(asc(assistantStepTable.position));

    const stepsByRun = new Map<string, StoredAssistantStep[]>();

    for (const row of stepRows) {
      const kind: ActionKind = actionKindSchema.parse(row.kind);
      const outcome: StepOutcome = stepOutcomeSchema.parse(row.outcome);

      const reason: RefusalReason | undefined =
        row.reason === null ? undefined : refusalReasonSchema.parse(row.reason);

      const input = jsonPayloadSchema.parse(row.input);
      const list = stepsByRun.get(row.runId) ?? [];

      list.push({
        id: row.id,
        position: row.position,
        action: row.action,
        kind,
        input,
        outcome,
        reason,
        effect: row.effect,
      });
      stepsByRun.set(row.runId, list);
    }

    const runsByMessage = new Map<string, StoredAssistantRun[]>();

    for (const row of runRows) {
      const outcome: AssistantRunOutcome = runOutcomeSchema.parse(row.outcome);
      const modelMessages = modelMessagesSchema.parse(row.modelMessages);
      const list = runsByMessage.get(row.messageId) ?? [];

      list.push({
        id: row.id,
        position: row.position,
        modelMessages,
        outcome,
        reply: row.reply,
        steps: stepsByRun.get(row.id) ?? [],
        createdAt: row.createdAt,
      });
      runsByMessage.set(row.messageId, list);
    }

    const messages: StoredConversationMessage[] = messageRows.map((row) => ({
      id: row.id,
      position: row.position,
      kind: messageKindSchema.parse(row.kind),
      text: row.text,
      viewAtSend: discoverySearchSchema.parse(row.viewAtSend),
      turnInput: row.turnInput,
      createdAt: row.createdAt,
      runs: runsByMessage.get(row.id) ?? [],
    }));

    const last = messages[messages.length - 1];

    return {
      conversationId: conversation.id,
      messages,
      nextPosition: last === undefined ? 1 : last.position + 1,
      usage: { day: todayLisbon, requests },
    };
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
