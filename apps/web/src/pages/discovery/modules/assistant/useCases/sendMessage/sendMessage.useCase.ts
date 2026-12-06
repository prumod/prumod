import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ActionCatalogue, ActionContext } from "../../../../../../shared/actions/actions.js";
import {
  lisbonDate,
  type ListLotesUseCase,
} from "../../../../../../shared/modules/discovery/discovery.js";
import type { AssistantRuntime } from "../../infra/outgoing/assistantRuntime/assistant.runtime.js";
import { AssistantLoop } from "../assistantLoop.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";
import {
  ConversationPositionConflictError,
  type ConversationMessageView,
  type StoredAssistantStep,
} from "../../domain/conversation.types.js";
import { GuardedTools, SUBREQUEST_LIMIT } from "../guardedTools.js";
import { ModelInput } from "../modelInput.js";
import { sendMessageInputSchema, type SendMessageInputDto } from "./sendMessage.schema.js";

const DEFAULT_DAILY_LIMIT = 20;
const DEFAULT_MAX_ACTIONS = 10;

/**
 * How long a request holds its person's conversation if it never saves or releases it (a crash):
 * longer than a full 10-action run, short enough that the person is not blocked for long.
 */
const REQUEST_CLAIM_MS = 3 * 60_000;

/**
 * Subrequests made before the loop starts, counted for GuardedTools' budget: the sign-in before
 * the use case (session, session refresh, access, company: 4 at most), the claim, `load` (one
 * batch), the turn block's listing (2 queries: the lotes and the recolha dates), and the first
 * model call with its one retry.
 */
const SUBREQUESTS_BEFORE_LOOP = 4 + 1 + 1 + 2 + 2;

const CONFLICT_MESSAGE = "A conversa foi atualizada por outro pedido.";

export type SendMessageDependencies = {
  readonly conversations: ConversationRepository;
  readonly listLotes: ListLotesUseCase;
  readonly catalogue: ActionCatalogue<ActionContext<Company>>;
  readonly runtime: AssistantRuntime;
  readonly modelInput?: ModelInput;
  readonly dailyLimit?: number;
  readonly maxActions?: number;
  /** The Worker's subrequest limit; only a test lowers it. */
  readonly subrequestLimit?: number;
};

export type SendMessageResult =
  | {
      readonly kind: "replied";
      readonly message: ConversationMessageView;
      readonly nextPosition: number;
      /** Position of the last message the conversation's summary covers after this request, or null. */
      readonly summarizedThrough: number | null;
    }
  | {
      readonly kind: "refused";
      readonly reason: "invalidInput" | "dailyLimit" | "tooLarge";
      readonly message: string;
    }
  | {
      readonly kind: "conflict";
      readonly message: string;
    }
  | {
      readonly kind: "unavailable";
      readonly message: string;
    }
  | {
      readonly kind: "aborted";
    };

/**
 * Handles one natural-language request from an approved person (PRD stories 33, 36; design «Assistant loop»):
 * validates input, claims the person's conversation before any model call (one request at a time),
 * enforces the per-person daily limit and the position guard, runs AssistantLoop with read-only
 * GuardedTools, and commits the turn, with the summary a compaction wrote, in one atomic write
 * that also ends the claim. Every other
 * outcome releases the claim; a claim left by a crash expires after REQUEST_CLAIM_MS.
 */
export class SendMessageUseCase {
  private readonly loop: AssistantLoop;
  private readonly dailyLimit: number;
  private readonly maxActions: number;

  constructor(private readonly dependencies: SendMessageDependencies) {
    this.loop = new AssistantLoop(
      dependencies.runtime,
      dependencies.modelInput ?? new ModelInput(),
    );
    this.dailyLimit = dependencies.dailyLimit ?? DEFAULT_DAILY_LIMIT;
    this.maxActions = dependencies.maxActions ?? DEFAULT_MAX_ACTIONS;
  }

  async execute(
    context: ActionContext<Company>,
    input: SendMessageInputDto,
    signal?: AbortSignal,
  ): Promise<SendMessageResult> {
    const parsed = sendMessageInputSchema.safeParse(input);

    if (!parsed.success) {
      return {
        kind: "refused",
        reason: "invalidInput",
        message: parsed.error.issues[0]?.message ?? "Escreva um pedido antes de enviar.",
      };
    }

    const today = lisbonDate(context.now);
    const { conversations } = this.dependencies;

    const until = new Date(context.now.getTime() + REQUEST_CLAIM_MS);

    const claimed = await conversations.claimRequest({
      companyId: context.company.id,
      ownerUserId: context.actor.userId,
      usageDay: today,
      now: context.now,
      until,
    });

    if (!claimed) return { kind: "conflict", message: CONFLICT_MESSAGE };

    let result: SendMessageResult | undefined;

    try {
      result = await this.answer(context, parsed.data, today, signal);

      return result;
    } finally {
      if (result?.kind !== "replied") {
        await conversations.releaseRequest(context.company.id, context.actor.userId, until);
      }
    }
  }

  private async answer(
    context: ActionContext<Company>,
    input: SendMessageInputDto,
    today: string,
    signal: AbortSignal | undefined,
  ): Promise<SendMessageResult> {
    const { text, view, position } = input;

    const loaded = await this.dependencies.conversations.load(
      context.company.id,
      context.actor.userId,
      today,
    );

    if (loaded.usage.requests >= this.dailyLimit) {
      return {
        kind: "refused",
        reason: "dailyLimit",
        message: "Atingiu o limite de pedidos ao assistente por hoje.",
      };
    }

    if (position !== loaded.nextPosition) {
      return { kind: "conflict", message: CONFLICT_MESSAGE };
    }

    const currentList = await this.dependencies.listLotes.execute(
      { company: context.company, now: context.now },
      view,
    );

    const tools = new GuardedTools({
      catalogue: this.dependencies.catalogue,
      context,
      allowedKinds: ["read"],
      maxActions: this.maxActions,
      subrequestsSpent: SUBREQUESTS_BEFORE_LOOP,
      subrequestLimit: this.dependencies.subrequestLimit ?? SUBREQUEST_LIMIT,
    });

    let loopResult;

    try {
      loopResult = await this.loop.run({
        conversation: loaded,
        turn: {
          company: context.company,
          now: context.now,
          view,
          currentList,
          text,
        },
        tools,
        maxActions: this.maxActions,
        signal,
      });
    } catch {
      if (signal?.aborted) return { kind: "aborted" };

      return {
        kind: "unavailable",
        message: "O assistente não está disponível agora.",
      };
    }

    if (signal?.aborted) return { kind: "aborted" };

    if (loopResult.outcome === "tooLarge") {
      return {
        kind: "refused",
        reason: "tooLarge",
        message: loopResult.reply,
      };
    }

    if (loopResult.outcome === "unavailable" && loopResult.steps.length === 0) {
      return {
        kind: "unavailable",
        message: loopResult.reply,
      };
    }

    const conversationId = loaded.conversationId ?? crypto.randomUUID();
    const messageId = crypto.randomUUID();
    const runId = crypto.randomUUID();
    const createdAt = context.now;

    const storedSteps: StoredAssistantStep[] = loopResult.steps.map((step, index) => ({
      id: crypto.randomUUID(),
      position: index + 1,
      action: step.action,
      kind: step.kind,
      input: step.input,
      outcome: step.outcome,
      reason: step.reason,
      effect: step.effect,
    }));

    try {
      await this.dependencies.conversations.saveTurn({
        companyId: context.company.id,
        ownerUserId: context.actor.userId,
        conversationId,
        createConversation: loaded.conversationId === null,
        message: {
          id: messageId,
          position,
          kind: "request",
          text,
          viewAtSend: view,
          turnInput: loopResult.turnInput,
          createdAt,
        },
        run: {
          id: runId,
          position: 1,
          modelMessages: loopResult.modelMessages,
          outcome: loopResult.outcome,
          reply: loopResult.reply,
          createdAt,
        },
        steps: storedSteps,
        summary:
          loopResult.compaction === undefined
            ? undefined
            : {
                messageId: loopResult.compaction.coversMessageId,
                text: loopResult.compaction.text,
              },
        usageDay: today,
      });
    } catch (error) {
      if (error instanceof ConversationPositionConflictError) {
        return { kind: "conflict", message: error.message };
      }

      throw error;
    }

    return {
      kind: "replied",
      nextPosition: position + 1,
      summarizedThrough:
        loopResult.compaction?.coversPosition ?? loaded.summary?.throughPosition ?? null,
      message: {
        id: messageId,
        position,
        kind: "request",
        text,
        createdAt: createdAt.toISOString(),
        reply: loopResult.reply,
        outcome: loopResult.outcome,
        steps: storedSteps.map((step) => ({
          id: step.id,
          action: step.action,
          kind: step.kind,
          outcome: step.outcome,
          reason: step.reason,
          effect: step.effect,
        })),
      },
    };
  }
}
