import { err, ok, Spy, type Result } from "@prumod/shared/model";
import type {
  ConversationRepository,
  RequestClaim,
  RecordAnswerRecord,
  RecordOutcomeRecord,
  SaveConfirmationRecord,
  SaveTurnRecord,
} from "./conversation.repository.js";
import type { StoredAssistantStep, StoredConversationMessage } from "../../domain/conversation.js";
import { InMemoryContextItemRepositorySpy } from "../contextItem/InMemoryContextItemRepositorySpy.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationHistoryReadModel } from "../../domain/conversationHistory.readModel.js";
import type { LoadedConversationReadModel } from "../../domain/loadedConversation.readModel.js";

type StoredConversation = {
  readonly id: string;
  readonly companyId: string;
  ownerUserId: string | null;
  messages: StoredConversationMessage[];
  /** The summary stored with the last message it covers; goes with that message. */
  summary: { messageId: string; text: string } | undefined;
};

type StoredUsage = {
  companyId: string;
  day: string;
  requests: number;
  inFlightUntil: Date | null;
};

/**
 * In-memory ConversationRepository matching DrizzleConversationRepository's private scoping,
 * atomic batch semantics, unique position enforcement, request claim, and daily Lisbon usage counter.
 */
export class InMemoryConversationRepositorySpy
  extends Spy<ConversationRepository>
  implements ConversationRepository
{
  private readonly conversations = new Map<string, StoredConversation>();
  private readonly usage = new Map<string, StoredUsage>();

  /**
   * `contextItems` is the store the turns' context items go to: the one the context repository
   * reads. Without it, a turn that carries a context item is refused rather than dropped.
   */
  constructor(private readonly contextItems?: InMemoryContextItemRepositorySpy) {
    super();
  }

  private attachContextItems(turn: SaveTurnRecord): void {
    const added = turn.contextItems?.added ?? [];
    const sentIds = turn.contextItems?.sentIds ?? [];

    if (added.length === 0 && sentIds.length === 0) return;

    if (this.contextItems === undefined) {
      throw new Error("This conversation spy has no context item store for the turn's items.");
    }

    this.contextItems.attachTurn({
      companyId: turn.companyId,
      ownerUserId: turn.ownerUserId,
      messageId: turn.message.id,
      added,
      sentIds,
    });
  }

  private attachConfirmationItems(confirmation: SaveConfirmationRecord): void {
    const added = confirmation.contextItems?.added ?? [];

    if (added.length === 0) return;

    if (this.contextItems === undefined) {
      throw new Error(
        "This conversation spy has no context item store for the confirmation's items.",
      );
    }

    this.contextItems.attachTurn({
      companyId: confirmation.companyId,
      ownerUserId: confirmation.ownerUserId,
      messageId: confirmation.messageId,
      added,
      sentIds: [],
    });
  }

  private findByOwner(companyId: string, ownerUserId: string): StoredConversation | undefined {
    for (const conversation of this.conversations.values()) {
      if (conversation.companyId === companyId && conversation.ownerUserId === ownerUserId) {
        return conversation;
      }
    }

    return undefined;
  }

  async load(
    companyId: string,
    ownerUserId: string,
    todayLisbon: string,
  ): Promise<LoadedConversationReadModel> {
    this.record("load", companyId, ownerUserId, todayLisbon);

    const conversation = this.findByOwner(companyId, ownerUserId);
    const usageRow = this.usage.get(ownerUserId);

    const requests =
      usageRow !== undefined && usageRow.companyId === companyId && usageRow.day === todayLisbon
        ? usageRow.requests
        : 0;

    if (!conversation) {
      return {
        conversationId: null,
        messages: [],
        summary: null,
        nextPosition: 1,
        usage: { day: todayLisbon, requests },
      };
    }

    const sorted = [...conversation.messages].sort((a, b) => a.position - b.position);
    const last = sorted[sorted.length - 1];
    const covered = sorted.find((message) => message.id === conversation.summary?.messageId);

    // As the Drizzle adapter reads them: a message the summary covers has no runs, unless one of
    // its steps is still `applying`.
    const messages = sorted.map((message) =>
      covered !== undefined &&
      message.position <= covered.position &&
      !message.runs.some((run) => run.steps.some((step) => step.confirmation === "applying"))
        ? { ...message, runs: [] }
        : message,
    );

    return {
      conversationId: conversation.id,
      messages,
      summary:
        conversation.summary === undefined || covered === undefined
          ? null
          : {
              messageId: covered.id,
              throughPosition: covered.position,
              text: conversation.summary.text,
            },
      nextPosition: last === undefined ? 1 : last.position + 1,
      usage: { day: todayLisbon, requests },
    };
  }

  async history(companyId: string, ownerUserId: string): Promise<ConversationHistoryReadModel> {
    this.record("history", companyId, ownerUserId);

    const conversation = this.findByOwner(companyId, ownerUserId);
    const sorted = [...(conversation?.messages ?? [])].sort((a, b) => a.position - b.position);
    const last = sorted[sorted.length - 1];
    const covered = sorted.find((message) => message.id === conversation?.summary?.messageId);

    return {
      messages: sorted.map((message) => ({
        id: message.id,
        position: message.position,
        kind: message.kind,
        text: message.text,
        createdAt: message.createdAt,
        runs: message.runs.map((run) => ({
          id: run.id,
          position: run.position,
          outcome: run.outcome,
          reply: run.reply,
          createdAt: run.createdAt,
          steps: run.steps.map(({ input: _input, ...step }) => step),
        })),
      })),
      summarizedThrough: covered?.position ?? null,
      nextPosition: last === undefined ? 1 : last.position + 1,
    };
  }

  async claimRequest(claim: RequestClaim): Promise<boolean> {
    this.record("claimRequest", claim);

    const usage = this.usage.get(claim.ownerUserId);

    if (usage === undefined) {
      this.usage.set(claim.ownerUserId, {
        companyId: claim.companyId,
        day: claim.usageDay,
        requests: 0,
        inFlightUntil: claim.until,
      });

      return true;
    }

    if (usage.companyId !== claim.companyId) return false;

    if (usage.inFlightUntil !== null && usage.inFlightUntil > claim.now) return false;

    usage.inFlightUntil = claim.until;

    return true;
  }

  async holdsClaim(companyId: string, ownerUserId: string, until: Date): Promise<boolean> {
    this.record("holdsClaim", companyId, ownerUserId, until);

    return this.claimHeld(companyId, ownerUserId, until);
  }

  /** The person's usage still holds the claim that ends at `until`. */
  private claimHeld(companyId: string, ownerUserId: string, until: Date): boolean {
    const usage = this.usage.get(ownerUserId);

    return usage?.companyId === companyId && usage.inFlightUntil?.getTime() === until.getTime();
  }

  async releaseRequest(companyId: string, ownerUserId: string, until: Date): Promise<void> {
    this.record("releaseRequest", companyId, ownerUserId, until);

    const usage = this.usage.get(ownerUserId);

    if (usage?.companyId === companyId && usage.inFlightUntil?.getTime() === until.getTime())
      usage.inFlightUntil = null;
  }

  async saveTurn(turn: SaveTurnRecord): Promise<Result<void, ConversationPositionConflict>> {
    this.record("saveTurn", turn);

    // Only while the request's claim is its own, as the database's gate: a request that lost the
    // conversation to another one saves nothing (review E, finding 2).
    if (!this.claimHeld(turn.companyId, turn.ownerUserId, turn.claimUntil)) {
      return err(new ConversationPositionConflict());
    }

    const existingForOwner = this.findByOwner(turn.companyId, turn.ownerUserId);

    if (turn.createConversation && existingForOwner !== undefined) {
      return err(new ConversationPositionConflict());
    }

    const target = existingForOwner ?? this.conversations.get(turn.conversationId);

    if (!turn.createConversation && target === undefined) {
      return err(new ConversationPositionConflict());
    }

    if (
      target !== undefined &&
      target.messages.some((message) => message.position === turn.message.position)
    ) {
      return err(new ConversationPositionConflict());
    }

    // All preconditions succeeded: apply the whole turn atomically.
    const conversation: StoredConversation = target ?? {
      id: turn.conversationId,
      companyId: turn.companyId,
      ownerUserId: turn.ownerUserId,
      messages: [],
      summary: undefined,
    };

    const nextMessage: StoredConversationMessage = {
      id: turn.message.id,
      position: turn.message.position,
      kind: turn.message.kind,
      text: turn.message.text,
      viewAtSend: turn.message.viewAtSend,
      turnInput: turn.message.turnInput,
      createdAt: turn.message.createdAt,
      runs: [
        {
          id: turn.run.id,
          position: turn.run.position,
          modelMessages: turn.run.modelMessages,
          outcome: turn.run.outcome,
          reply: turn.run.reply,
          steps: turn.steps,
          createdAt: turn.run.createdAt,
        },
      ],
    };

    // The new request leaves the earlier data changes without an answer «Não confirmada».
    conversation.messages = [
      ...conversation.messages.map((message) => ({
        ...message,
        runs: message.runs.map((run) => ({
          ...run,
          steps: run.steps.map((step) =>
            step.confirmation === "pending"
              ? { ...step, confirmation: "naoConfirmada" as const }
              : step,
          ),
        })),
      })),
      nextMessage,
    ];

    if (turn.summary !== undefined) conversation.summary = { ...turn.summary };
    this.conversations.set(conversation.id, conversation);

    // The turn's items are written with it, as the batch writes them.
    this.attachContextItems(turn);

    const previousUsage = this.usage.get(turn.ownerUserId);

    const nextRequests =
      previousUsage !== undefined &&
      previousUsage.companyId === turn.companyId &&
      previousUsage.day === turn.usageDay
        ? previousUsage.requests + 1
        : 1;

    // Ends this request's claim only; a later request's claim stays (as releaseRequest).
    const inFlightUntil =
      previousUsage?.inFlightUntil?.getTime() === turn.claimUntil.getTime()
        ? null
        : (previousUsage?.inFlightUntil ?? null);

    this.usage.set(turn.ownerUserId, {
      companyId: turn.companyId,
      day: turn.usageDay,
      requests: nextRequests,
      inFlightUntil,
    });

    return ok(undefined);
  }

  async recordAnswer(record: RecordAnswerRecord): Promise<boolean> {
    this.record("recordAnswer", record);

    if (!this.claimHeld(record.companyId, record.ownerUserId, record.claimUntil)) return false;

    // Only an unfinished step takes an answer, as the Drizzle update's filter.
    return this.answerStep(record, (step) =>
      ["pending", "applying"].includes(step.confirmation ?? ""),
    );
  }

  async recordOutcome(record: RecordOutcomeRecord): Promise<void> {
    this.record("recordOutcome", record);

    this.answerStep(record, (step) => step.confirmation === "applying");
  }

  /** Stores the answer on the named step of the person's message when `takes` admits it. */
  private answerStep(
    record: RecordOutcomeRecord | RecordAnswerRecord,
    takes: (step: StoredAssistantStep) => boolean,
  ): boolean {
    const { answer } = record;
    const conversation = this.findByOwner(record.companyId, record.ownerUserId);
    const message = conversation?.messages.find((each) => each.id === record.messageId);

    const step = message?.runs
      .flatMap((run) => run.steps)
      .find((each) => each.id === answer.stepId);

    if (conversation === undefined || step === undefined || !takes(step)) return false;

    const answered = (each: StoredAssistantStep): StoredAssistantStep =>
      each.id !== answer.stepId
        ? each
        : {
            ...each,
            confirmation: answer.confirmation,
            outcome: answer.outcome,
            reason: answer.reason,
            effect: answer.effect,
            dataChanges: answer.dataChanges,
          };

    conversation.messages = conversation.messages.map((each) =>
      each.id !== record.messageId
        ? each
        : { ...each, runs: each.runs.map((run) => ({ ...run, steps: run.steps.map(answered) })) },
    );

    return true;
  }

  async saveConfirmation(
    confirmation: SaveConfirmationRecord,
  ): Promise<Result<void, ConversationPositionConflict>> {
    this.record("saveConfirmation", confirmation);

    const conversation = this.findByOwner(confirmation.companyId, confirmation.ownerUserId);
    const message = conversation?.messages.find((each) => each.id === confirmation.messageId);

    if (
      conversation === undefined ||
      message === undefined ||
      !(await this.holdsClaim(
        confirmation.companyId,
        confirmation.ownerUserId,
        confirmation.claimUntil,
      )) ||
      message.runs.some((run) => run.position === confirmation.run.position)
    ) {
      return err(new ConversationPositionConflict());
    }

    const next = {
      ...message,
      runs: [
        ...message.runs,
        {
          id: confirmation.run.id,
          position: confirmation.run.position,
          modelMessages: confirmation.run.modelMessages,
          outcome: confirmation.run.outcome,
          reply: confirmation.run.reply,
          steps: confirmation.steps,
          createdAt: confirmation.run.createdAt,
        },
      ],
    };

    conversation.messages = conversation.messages.map((each) =>
      each.id === message.id ? next : each,
    );

    const usage = this.usage.get(confirmation.ownerUserId);

    this.attachConfirmationItems(confirmation);

    // Ends this request's claim only; a later request's claim stays (as releaseRequest).
    if (
      usage?.companyId === confirmation.companyId &&
      usage.inFlightUntil?.getTime() === confirmation.claimUntil.getTime()
    )
      usage.inFlightUntil = null;

    return ok(undefined);
  }

  async discardFrom(companyId: string, ownerUserId: string, fromPosition: number): Promise<void> {
    this.record("discardFrom", companyId, ownerUserId, fromPosition);

    const conversation = this.findByOwner(companyId, ownerUserId);

    if (conversation === undefined) return;

    const idsWhere = (matches: (position: number) => boolean) =>
      conversation.messages
        .filter((message) => matches(message.position))
        .map((message) => message.id);

    this.contextItems?.applyRevert({
      companyId,
      ownerUserId,
      revertedMessageId: idsWhere((position) => position === fromPosition)[0],
      laterMessageIds: idsWhere((position) => position > fromPosition),
      fromMessageIds: idsWhere((position) => position >= fromPosition),
    });

    conversation.messages = conversation.messages.filter(
      (message) => message.position < fromPosition,
    );

    // The summary goes with the message it covers, as the row cascades from that message.
    if (!conversation.messages.some((message) => message.id === conversation.summary?.messageId)) {
      conversation.summary = undefined;
    }
  }

  async discardConversation(companyId: string, ownerUserId: string): Promise<void> {
    this.record("discardConversation", companyId, ownerUserId);

    this.contextItems?.applyNewConversation(companyId, ownerUserId);

    const conversation = this.findByOwner(companyId, ownerUserId);

    if (conversation !== undefined) this.conversations.delete(conversation.id);
  }

  /**
   * Simulates account removal (`ON DELETE SET NULL` on conversation and context item, `CASCADE` on
   * usage): the conversation, its text and its items stay, without an owner.
   */
  anonymizeOwner(ownerUserId: string): void {
    for (const conversation of this.conversations.values()) {
      if (conversation.ownerUserId === ownerUserId) conversation.ownerUserId = null;
    }

    this.contextItems?.anonymizeOwner(ownerUserId);
    this.usage.delete(ownerUserId);
  }

  /**
   * Puts the steps of a message back to waiting for the person, which a later turn would have left
   * «Não confirmada». The contract test uses it to reach a state only a direct caller of
   * `saveConfirmation` can ask for.
   */
  reopenPendingSteps(messageId: string): void {
    for (const conversation of this.conversations.values()) {
      conversation.messages = conversation.messages.map((message) =>
        message.id === messageId
          ? {
              ...message,
              runs: message.runs.map((run) => ({
                ...run,
                steps: run.steps.map((step) =>
                  step.kind === "data"
                    ? {
                        ...step,
                        confirmation: "pending" as const,
                        outcome: "awaitingConfirmation" as const,
                      }
                    : step,
                ),
              })),
            }
          : message,
      );
    }
  }

  /** Seeds a daily usage count directly for acceptance scenarios. */
  setUsage(companyId: string, ownerUserId: string, day: string, requests: number): void {
    this.usage.set(ownerUserId, { companyId, day, requests, inFlightUntil: null });
  }
}
