import { err, ok, type Result } from "@prumod/shared/model";
import {
  and,
  asc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  max,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Database } from "@prumod/db";
import { z } from "zod";
import type {
  ActionInputPayload,
  ActionKind,
  RefusalReason,
  StepOutcome,
} from "../../../../../../shared/actions/actions.js";
import { discoverySearchSchema } from "../../../../../../shared/modules/discovery/discovery.js";
import type {
  ConversationRepository,
  RequestClaim,
  RecordAnswerRecord,
  RecordOutcomeRecord,
  SaveConfirmationRecord,
  SaveTurnRecord,
} from "./conversation.repository.js";
import type {
  AssistantModelMessage,
  HistoryMessage,
  HistoryRun,
  StoredAssistantRun,
  StoredAssistantStep,
  StoredConversationMessage,
  StepConfirmation,
  StoredConversationSummary,
  StoredDataChange,
  StoredStepSummary,
} from "../../domain/conversation.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationHistoryReadModel } from "../../domain/conversationHistory.readModel.js";
import type { LoadedConversationReadModel } from "../../domain/loadedConversation.readModel.js";
import { contextItemTable } from "../../infra/outgoing/drizzle/contextItemTable.server.js";
import { contextItemInserts } from "../contextItem/DrizzleContextItemRepository.server.js";
import {
  assistantRunTable,
  assistantStepTable,
  assistantUsageTable,
  conversationMessageTable,
  conversationSummaryTable,
  conversationTable,
} from "../../infra/outgoing/drizzle/conversationTable.server.js";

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
const confirmationSchema = z.enum(["pending", "confirmed", "cancelled", "naoConfirmada"]);

const dataChangeTextSchema = z.object({ text: z.string(), origin: z.string().optional() });

const storedDataChangesSchema: z.ZodType<readonly StoredDataChange[]> = z.array(
  z.object({
    entity: z.string(),
    entityId: z.string(),
    field: z.string(),
    oldValue: z.unknown(),
    newValue: z.unknown(),
    label: z.string(),
    from: dataChangeTextSchema,
    to: dataChangeTextSchema,
  }),
);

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
  "writeFailed",
  "changedMeanwhile",
]);

const pgErrorSchema = z.object({
  code: z.string().optional(),
  constraint: z.string().optional(),
  column: z.string().optional(),
  table: z.string().optional(),
  message: z.string().optional(),
});

function isRefusedByGate(
  error: Error,
  gate: { readonly column: string; readonly table: string },
): boolean {
  return [error, error.cause].some((candidate) => {
    const parsed = pgErrorSchema.safeParse(candidate);

    if (!parsed.success || parsed.data.code !== "23502") return false;

    const text = `${parsed.data.column ?? ""} ${parsed.data.table ?? ""} ${parsed.data.message ?? ""}`;

    return text.includes(gate.column) && text.includes(gate.table);
  });
}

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

function confirmationColumns(confirmation: StepConfirmation | undefined) {
  return confirmation === "applying"
    ? { confirmation: "confirmed", applying: true }
    : { confirmation: confirmation ?? null, applying: false };
}

function stepSummaryOf(row: {
  id: string;
  position: number;
  action: string;
  kind: string;
  outcome: string;
  reason: string | null;
  effect: string;
  confirmation: string | null;
  applying: boolean;
  dataChanges: unknown;
}): StoredStepSummary {
  const kind: ActionKind = actionKindSchema.parse(row.kind);
  const outcome: StepOutcome = stepOutcomeSchema.parse(row.outcome);

  const reason: RefusalReason | undefined =
    row.reason === null ? undefined : refusalReasonSchema.parse(row.reason);

  const confirmation: StepConfirmation | undefined = row.applying
    ? "applying"
    : row.confirmation === null
      ? undefined
      : confirmationSchema.parse(row.confirmation);

  return {
    id: row.id,
    position: row.position,
    action: row.action,
    kind,
    outcome,
    reason,
    effect: row.effect,
    confirmation,
    dataChanges:
      row.dataChanges === null || row.dataChanges === undefined
        ? undefined
        : storedDataChangesSchema.parse(row.dataChanges),
  };
}

function summaryOf(
  row: { messageId: string; throughPosition: number; text: string } | undefined,
): StoredConversationSummary | null {
  return row === undefined
    ? null
    : { messageId: row.messageId, throughPosition: row.throughPosition, text: row.text };
}

export class DrizzleConversationRepository implements ConversationRepository {
  constructor(private readonly db: Database) {}

  async load(
    companyId: string,
    ownerUserId: string,
    todayLisbon: string,
  ): Promise<LoadedConversationReadModel> {
    const { conversations, summary, uncoveredMessages, uncoveredRuns } = this.ownedBy(
      companyId,
      ownerUserId,
    );

    const lastPosition = this.db
      .select({ position: max(conversationMessageTable.position) })
      .from(conversationMessageTable)
      .where(inArray(conversationMessageTable.conversationId, conversations));

    const [usageRows, conversationRows, messageRows, summaryRows, runRows, stepRows] =
      await this.db.batch([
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
          .where(
            and(
              inArray(conversationMessageTable.conversationId, conversations),
              or(
                inArray(conversationMessageTable.id, uncoveredMessages),
                eq(conversationMessageTable.position, lastPosition),
              ),
            ),
          )
          .orderBy(asc(conversationMessageTable.position)),
        summary,
        this.db
          .select()
          .from(assistantRunTable)
          .where(inArray(assistantRunTable.messageId, uncoveredMessages))
          .orderBy(asc(assistantRunTable.position)),
        this.db
          .select()
          .from(assistantStepTable)
          .where(inArray(assistantStepTable.runId, uncoveredRuns))
          .orderBy(asc(assistantStepTable.position)),
      ]);

    const [usageRow] = usageRows;
    const requests = usageRow !== undefined && usageRow.day === todayLisbon ? usageRow.requests : 0;
    const [conversation] = conversationRows;

    if (!conversation) {
      return {
        conversationId: null,
        messages: [],
        summary: null,
        nextPosition: 1,
        usage: { day: todayLisbon, requests },
      };
    }

    const stepsByRun = new Map<string, StoredAssistantStep[]>();

    for (const row of stepRows) {
      const list = stepsByRun.get(row.runId) ?? [];

      list.push({
        ...stepSummaryOf(row),
        input: jsonPayloadSchema.parse(row.input),
        refusedByGuard: row.refusedByGuard || undefined,
      });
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
      summary: summaryOf(summaryRows[0]),
      nextPosition: last === undefined ? 1 : last.position + 1,
      usage: { day: todayLisbon, requests },
    };
  }

  async history(companyId: string, ownerUserId: string): Promise<ConversationHistoryReadModel> {
    const { conversations, summary, messages, runs } = this.ownedBy(companyId, ownerUserId);

    const [messageRows, summaryRows, runRows, stepRows] = await this.db.batch([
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
      summary,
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
          confirmation: assistantStepTable.confirmation,
          applying: assistantStepTable.applying,
          dataChanges: assistantStepTable.dataChanges,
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

    return {
      messages: history,
      summarizedThrough: summaryRows[0]?.throughPosition ?? null,
      nextPosition: last === undefined ? 1 : last.position + 1,
    };
  }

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

    const summary = this.db
      .select({
        messageId: conversationSummaryTable.messageId,
        throughPosition: conversationMessageTable.position,
        text: conversationSummaryTable.text,
      })
      .from(conversationSummaryTable)
      .innerJoin(
        conversationMessageTable,
        eq(conversationMessageTable.id, conversationSummaryTable.messageId),
      )
      .where(inArray(conversationSummaryTable.conversationId, conversations))
      .limit(1);

    const coveredThrough = this.db
      .select({ position: conversationMessageTable.position })
      .from(conversationSummaryTable)
      .innerJoin(
        conversationMessageTable,
        eq(conversationMessageTable.id, conversationSummaryTable.messageId),
      )
      .where(inArray(conversationSummaryTable.conversationId, conversations))
      .limit(1);

    const unsettledMessages = this.db
      .select({ id: assistantRunTable.messageId })
      .from(assistantStepTable)
      .innerJoin(assistantRunTable, eq(assistantRunTable.id, assistantStepTable.runId))
      .where(and(inArray(assistantStepTable.runId, runs), eq(assistantStepTable.applying, true)));

    const uncoveredMessages = this.db
      .select({ id: conversationMessageTable.id })
      .from(conversationMessageTable)
      .where(
        and(
          inArray(conversationMessageTable.conversationId, conversations),
          or(
            sql`${conversationMessageTable.position} > coalesce((${coveredThrough}), 0)`,
            inArray(conversationMessageTable.id, unsettledMessages),
          ),
        ),
      );

    const uncoveredRuns = this.db
      .select({ id: assistantRunTable.id })
      .from(assistantRunTable)
      .where(inArray(assistantRunTable.messageId, uncoveredMessages));

    return { conversations, messages, runs, summary, uncoveredMessages, uncoveredRuns };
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
        setWhere: and(
          eq(assistantUsageTable.companyId, claim.companyId),
          or(
            isNull(assistantUsageTable.inFlightUntil),
            lte(assistantUsageTable.inFlightUntil, claim.now),
          ),
        ),
      })
      .returning({ userId: assistantUsageTable.userId });

    return claimed.length === 1;
  }

  async holdsClaim(companyId: string, ownerUserId: string, until: Date): Promise<boolean> {
    const held = await this.db
      .select({ userId: assistantUsageTable.userId })
      .from(assistantUsageTable)
      .where(this.claimHeld(companyId, ownerUserId, until));

    return held.length === 1;
  }

  private claimHeld(companyId: string, ownerUserId: string, until: Date) {
    return and(
      eq(assistantUsageTable.companyId, companyId),
      eq(assistantUsageTable.userId, ownerUserId),
      eq(assistantUsageTable.inFlightUntil, until),
    );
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

  async saveTurn(turn: SaveTurnRecord): Promise<Result<void, ConversationPositionConflict>> {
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

    const claimHeld = exists(
      this.db
        .select({ one: sql`1` })
        .from(assistantUsageTable)
        .where(this.claimHeld(turn.companyId, turn.ownerUserId, turn.claimUntil)),
    );

    const insertMessage = this.db.insert(conversationMessageTable).values({
      id: turn.message.id,
      conversationId: sql`(select ${turn.conversationId}::uuid where ${claimHeld})`,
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
          inFlightUntil: sql`CASE WHEN ${assistantUsageTable.inFlightUntil} = ${turn.claimUntil.toISOString()}::timestamptz THEN NULL ELSE ${assistantUsageTable.inFlightUntil} END`,
          requests: sql`CASE WHEN ${assistantUsageTable.day} = ${turn.usageDay}::date THEN ${assistantUsageTable.requests} + 1 ELSE 1 END`,
        },
      });

    const statements: [BatchItem<"pg">, ...BatchItem<"pg">[]] = [
      this.lockClaim(turn.companyId, turn.ownerUserId, turn.claimUntil),
      firstStatement,
    ];

    if (!turn.createConversation) {
      const { runs } = this.ownedBy(turn.companyId, turn.ownerUserId);

      statements.push(
        this.db
          .update(assistantStepTable)
          .set({ confirmation: "naoConfirmada" })
          .where(
            and(
              eq(assistantStepTable.confirmation, "pending"),
              inArray(assistantStepTable.runId, runs),
            ),
          ),
      );
    }

    statements.push(insertMessage, insertRun);

    const contextItems = turn.contextItems ?? { added: [], sentIds: [] };

    statements.push(...contextItems.added.flatMap((item) => contextItemInserts(this.db, item)));

    if (contextItems.sentIds.length > 0) {
      statements.push(
        this.db
          .update(contextItemTable)
          .set({ sentWithMessageId: turn.message.id })
          .where(
            and(
              eq(contextItemTable.companyId, turn.companyId),
              eq(contextItemTable.ownerUserId, turn.ownerUserId),
              isNull(contextItemTable.sentWithMessageId),
              inArray(contextItemTable.id, [...contextItems.sentIds]),
            ),
          ),
      );
    }

    if (turn.steps.length > 0) {
      statements.push(
        this.db.insert(assistantStepTable).values(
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
            ...confirmationColumns(step.confirmation),
            refusedByGuard: step.refusedByGuard === true,
            dataChanges: step.dataChanges ?? null,
            createdAt: turn.run.createdAt,
          })),
        ),
      );
    }

    if (turn.summary !== undefined) {
      statements.push(
        this.db
          .insert(conversationSummaryTable)
          .values({
            conversationId: turn.conversationId,
            messageId: turn.summary.messageId,
            text: turn.summary.text,
            createdAt: turn.run.createdAt,
          })
          .onConflictDoUpdate({
            target: conversationSummaryTable.conversationId,
            set: {
              messageId: turn.summary.messageId,
              text: turn.summary.text,
              createdAt: turn.run.createdAt,
            },
          }),
      );
    }

    statements.push(upsertUsage);

    try {
      await this.db.batch(statements);

      return ok(undefined);
    } catch (error) {
      if (
        error instanceof Error &&
        (isPositionConflictError(error) ||
          isRefusedByGate(error, { column: "conversation_id", table: "conversation_message" }))
      ) {
        return err(new ConversationPositionConflict());
      }

      throw error;
    }
  }

  async recordAnswer(record: RecordAnswerRecord): Promise<boolean> {
    const { companyId, ownerUserId, claimUntil } = record;

    const claimHeld = exists(
      this.db
        .select({ one: sql`1` })
        .from(assistantUsageTable)
        .where(this.claimHeld(companyId, ownerUserId, claimUntil)),
    );

    const [, stored] = await this.db.batch([
      this.lockClaim(companyId, ownerUserId, claimUntil),
      this.answerStep(
        record,
        and(
          or(eq(assistantStepTable.confirmation, "pending"), eq(assistantStepTable.applying, true)),
          claimHeld,
        ),
      ),
    ]);

    return stored.length === 1;
  }

  private lockClaim(companyId: string, ownerUserId: string, until: Date) {
    return this.db
      .select({ userId: assistantUsageTable.userId })
      .from(assistantUsageTable)
      .where(this.claimHeld(companyId, ownerUserId, until))
      .for("share");
  }

  async recordOutcome(record: RecordOutcomeRecord): Promise<void> {
    await this.answerStep(record, eq(assistantStepTable.applying, true));
  }

  private answerStep(
    { companyId, ownerUserId, messageId, answer }: RecordOutcomeRecord | RecordAnswerRecord,
    where: SQL | undefined,
  ) {
    const { messages } = this.ownedBy(companyId, ownerUserId);

    const messageRuns = this.db
      .select({ id: assistantRunTable.id })
      .from(assistantRunTable)
      .where(
        and(
          eq(assistantRunTable.messageId, messageId),
          inArray(assistantRunTable.messageId, messages),
        ),
      );

    return this.db
      .update(assistantStepTable)
      .set({
        ...confirmationColumns(answer.confirmation),
        outcome: answer.outcome,
        reason: answer.reason ?? null,
        effect: answer.effect,
        dataChanges: answer.dataChanges,
      })
      .where(
        and(
          eq(assistantStepTable.id, answer.stepId),
          inArray(assistantStepTable.runId, messageRuns),
          where,
        ),
      )
      .returning({ id: assistantStepTable.id });
  }

  async saveConfirmation(
    confirmation: SaveConfirmationRecord,
  ): Promise<Result<void, ConversationPositionConflict>> {
    const { run } = confirmation;
    const { messages } = this.ownedBy(confirmation.companyId, confirmation.ownerUserId);

    const ownMessageId = sql`(${this.db
      .select({ id: conversationMessageTable.id })
      .from(conversationMessageTable)
      .where(
        and(
          eq(conversationMessageTable.id, confirmation.messageId),
          inArray(conversationMessageTable.id, messages),
          exists(
            this.db
              .select({ one: sql`1` })
              .from(assistantUsageTable)
              .where(
                this.claimHeld(
                  confirmation.companyId,
                  confirmation.ownerUserId,
                  confirmation.claimUntil,
                ),
              ),
          ),
        ),
      )})`;

    const statements: [BatchItem<"pg">, ...BatchItem<"pg">[]] = [
      this.lockClaim(confirmation.companyId, confirmation.ownerUserId, confirmation.claimUntil),
      this.db.insert(assistantRunTable).values({
        id: run.id,
        messageId: ownMessageId,
        position: run.position,
        modelMessages: run.modelMessages,
        outcome: run.outcome,
        reply: run.reply,
        createdAt: run.createdAt,
      }),
      ...(confirmation.contextItems?.added ?? []).flatMap((item) =>
        contextItemInserts(this.db, item),
      ),
    ];

    if (confirmation.steps.length > 0) {
      statements.push(
        this.db.insert(assistantStepTable).values(
          confirmation.steps.map((step) => ({
            id: step.id,
            runId: run.id,
            position: step.position,
            action: step.action,
            kind: step.kind,
            input: step.input,
            outcome: step.outcome,
            reason: step.reason ?? null,
            effect: step.effect,
            ...confirmationColumns(step.confirmation),
            refusedByGuard: step.refusedByGuard === true,
            dataChanges: step.dataChanges ?? null,
            createdAt: run.createdAt,
          })),
        ),
      );
    }

    statements.push(
      this.db
        .update(assistantUsageTable)
        .set({ inFlightUntil: null })
        .where(
          and(
            eq(assistantUsageTable.companyId, confirmation.companyId),
            eq(assistantUsageTable.userId, confirmation.ownerUserId),
            eq(assistantUsageTable.inFlightUntil, confirmation.claimUntil),
          ),
        ),
    );

    try {
      await this.db.batch(statements);

      return ok(undefined);
    } catch (error) {
      if (
        error instanceof Error &&
        (isPositionConflictError(error) ||
          isRefusedByGate(error, { column: "message_id", table: "assistant_run" }))
      ) {
        return err(new ConversationPositionConflict());
      }

      throw error;
    }
  }

  private ownConversationIds(companyId: string, ownerUserId: string) {
    return this.db
      .select({ id: conversationTable.id })
      .from(conversationTable)
      .where(
        and(
          eq(conversationTable.companyId, companyId),
          eq(conversationTable.ownerUserId, ownerUserId),
        ),
      );
  }

  private ownMessageIds(companyId: string, ownerUserId: string, where: SQL | undefined) {
    return this.db
      .select({ id: conversationMessageTable.id })
      .from(conversationMessageTable)
      .where(
        and(
          inArray(
            conversationMessageTable.conversationId,
            this.ownConversationIds(companyId, ownerUserId),
          ),
          where,
        ),
      );
  }

  async discardFrom(companyId: string, ownerUserId: string, fromPosition: number): Promise<void> {
    const owned = and(
      eq(contextItemTable.companyId, companyId),
      eq(contextItemTable.ownerUserId, ownerUserId),
    );

    const statements: [BatchItem<"pg">, ...BatchItem<"pg">[]] = [
      this.db
        .update(contextItemTable)
        .set({ sentWithMessageId: null })
        .where(
          and(
            owned,
            inArray(
              contextItemTable.sentWithMessageId,
              this.ownMessageIds(
                companyId,
                ownerUserId,
                eq(conversationMessageTable.position, fromPosition),
              ),
            ),
            or(
              isNull(contextItemTable.writtenInMessageId),
              notInArray(
                contextItemTable.writtenInMessageId,
                this.ownMessageIds(
                  companyId,
                  ownerUserId,
                  gte(conversationMessageTable.position, fromPosition),
                ),
              ),
            ),
          ),
        ),
      this.db
        .delete(contextItemTable)
        .where(
          and(
            owned,
            inArray(
              contextItemTable.sentWithMessageId,
              this.ownMessageIds(
                companyId,
                ownerUserId,
                gt(conversationMessageTable.position, fromPosition),
              ),
            ),
          ),
        ),
      this.db
        .delete(contextItemTable)
        .where(
          and(
            owned,
            inArray(
              contextItemTable.writtenInMessageId,
              this.ownMessageIds(
                companyId,
                ownerUserId,
                gte(conversationMessageTable.position, fromPosition),
              ),
            ),
          ),
        ),
      this.db
        .delete(conversationMessageTable)
        .where(
          and(
            gte(conversationMessageTable.position, fromPosition),
            inArray(
              conversationMessageTable.conversationId,
              this.ownConversationIds(companyId, ownerUserId),
            ),
          ),
        ),
    ];

    await this.db.batch(statements);
  }

  async discardConversation(companyId: string, ownerUserId: string): Promise<void> {
    const owned = and(
      eq(contextItemTable.companyId, companyId),
      eq(contextItemTable.ownerUserId, ownerUserId),
    );

    const statements: [BatchItem<"pg">, ...BatchItem<"pg">[]] = [
      this.db
        .update(contextItemTable)
        .set({ writtenInMessageId: null })
        .where(
          and(
            owned,
            isNull(contextItemTable.sentWithMessageId),
            isNotNull(contextItemTable.writtenInMessageId),
          ),
        ),
      this.db
        .delete(contextItemTable)
        .where(and(owned, isNotNull(contextItemTable.sentWithMessageId))),
      this.db
        .delete(conversationTable)
        .where(
          and(
            eq(conversationTable.companyId, companyId),
            eq(conversationTable.ownerUserId, ownerUserId),
          ),
        ),
    ];

    await this.db.batch(statements);
  }
}
