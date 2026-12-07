import { err, Exception, ok, type Result } from "@prumod/shared/model";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import type { ActionCatalogue, ActionContext } from "../../../../../../shared/actions/actions.js";
import {
  DiscoveryView,
  lisbonDate,
  openScreenInputSchema,
  viewDtoOf,
  type DiscoveryActionContext,
  type DiscoveryViewDto,
  type ListLotesUseCase,
  type Screen,
} from "../../../../../../shared/modules/discovery/discovery.js";
import type {
  AssistantRuntime,
  AssistantUnavailableReason,
} from "../../infra/outgoing/assistantRuntime/assistant.runtime.js";
import type { AlertClient, AssistantAlert } from "../../domain/assistantAlert.js";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import { AssistantLoop } from "../assistantLoop.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";
import type { AssistantPreferenceRepository } from "../../repos/assistantPreference/assistantPreference.repository.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { ConversationMessageView, StoredAssistantStep } from "../../domain/conversation.js";
import { stepViewOf } from "../conversationView.js";
import { storedDataChangesOf } from "../storedDataChanges.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import { GuardedTools, SUBREQUEST_LIMIT } from "../guardedTools.js";
import { ModelInput } from "../modelInput.js";
import { RequestContextItems } from "../requestContextItems.js";
import { COMMENT_REQUEST_LINE, renderSentContext } from "../sentContext.js";
import type { CommentUseCase, CommentException } from "../comment/comment.useCase.js";
import type { GetContextUseCase } from "../getContext/getContext.useCase.js";
import {
  sendMessageInputSchema,
  type SendMessageInputDto,
  type SendMessageParsedDto,
} from "./sendMessage.schema.js";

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
 * batch), the person's mode, the turn block's listing (2 queries: the lotes and the recolha dates; a third looks up
 * chosen entidades the lotes do not hold), and the first model call with its one retry. The reads
 * that attach and render context items are counted by `TurnPlan.subrequests`.
 */
function subrequestsBeforeLoop(view: DiscoveryView): number {
  const entidadeLookup = view.search.entidadeIds.length > 0 ? 1 : 0;

  return 4 + 1 + 1 + 1 + 2 + entidadeLookup + 2;
}

/** The screen the last applied `openScreen` step opened, or null when the request opened none. */
function screenOpenedBy(steps: readonly StoredAssistantStep[]): Screen | null {
  return (
    steps
      .filter((step) => step.action === "openScreen" && step.outcome === "applied")
      .flatMap((step) => {
        const parsed = openScreenInputSchema.safeParse(step.input);

        return parsed.success ? [parsed.data.screen] : [];
      })
      .at(-1) ?? null
  );
}

export class InvalidMessageInput extends Exception("InvalidMessageInput")<{ message: string }> {
  constructor(message = "Escreva um pedido antes de enviar.") {
    super({ message });
  }
}

export class DailyRequestLimitReached extends Exception("DailyRequestLimitReached")<{
  message: string;
}> {
  constructor() {
    super({ message: "Atingiu o limite de pedidos ao assistente por hoje." });
  }
}

export class ConversationTooLarge extends Exception("ConversationTooLarge")<{ message: string }> {
  constructor(message: string) {
    super({ message });
  }
}

export class AssistantUnavailable extends Exception("AssistantUnavailable")<{ message: string }> {
  constructor(message = "O assistente não está disponível agora.") {
    super({ message });
  }
}

export class RequestAborted extends Exception("RequestAborted")<{ message: string }> {
  constructor() {
    super({ message: "Pedido cancelado." });
  }
}

export type SendMessageException =
  | InvalidMessageInput
  | DailyRequestLimitReached
  | ConversationTooLarge
  | ConversationPositionConflict
  | AssistantUnavailable
  | RequestAborted
  | CommentException;

/** The alert each reason raises (design «Production monitoring»); the daily allocation raises none. */
const ALERT_FOR: Readonly<Record<AssistantUnavailableReason, AssistantAlert | null>> = {
  error: "assistant_model_failed",
  spendLimit: "assistant_spend_limit_reached",
  dailyLimit: null,
};

export type SendMessageDependencies = {
  readonly conversations: ConversationRepository;
  readonly preferences: AssistantPreferenceRepository;
  readonly contexts: ContextItemRepository;
  readonly comment: CommentUseCase;
  readonly contextViews: GetContextUseCase;
  readonly alerts: AlertClient;
  readonly listLotes: ListLotesUseCase;
  readonly catalogue: ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>;
  readonly runtime: AssistantRuntime;
  readonly modelInput?: ModelInput;
  readonly dailyLimit?: number;
  readonly maxActions?: number;
  /** The Worker's subrequest limit; only a test lowers it. */
  readonly subrequestLimit?: number;
};

export type SendMessageReply = {
  readonly message: ConversationMessageView;
  /** The view after the request's view actions: the browser applies it unless the person changed theirs meanwhile. */
  readonly view: DiscoveryViewDto;
  /** The screen the request opened, if it did. */
  readonly screen: Screen | null;
  readonly nextPosition: number;
  /** Position of the last message the conversation's summary covers after this request, or null. */
  readonly summarizedThrough: number | null;
};

export type SendMessageOutcome = Result<SendMessageReply, SendMessageException>;

/**
 * What one message carries into its turn: its kind and text, the sent context the model reads, the
 * person's unsent items it takes with it, and the items it creates (a comment message's own).
 */
type TurnPlan = {
  readonly kind: "request" | "comment";
  /** The message's text, as the page shows it (a comment message's text is its comment). */
  readonly text: string;
  /** The request line the model reads: the person's question, or the comment message's fixed line. */
  readonly requestLine: string;
  readonly sentContext: string;
  readonly sentIds: readonly string[];
  readonly added: readonly ContextItem[];
  /** The queries that read and render the items, counted for GuardedTools' budget. */
  readonly subrequests: number;
};

/**
 * Handles one natural-language request from an approved person (PRD stories 33, 36; design «Assistant loop»):
 * validates input, claims the person's conversation before any model call (one request at a time),
 * enforces the per-person daily limit and the position guard, runs AssistantLoop with GuardedTools
 * that offer the read and the view actions on the view the request carries (and the data actions under the person's mode), and commits the turn, with the summary a compaction wrote, in one atomic write
 * that also ends the claim. Every other
 * outcome releases the claim; a claim left by a crash expires after REQUEST_CLAIM_MS. A model
 * that did not answer raises its alert.
 *
 * A request attaches the unsent items the person sees (design «Comments and citations (context)»).
 * A comment message («Enviar ao assistente») carries only its own comment. The items the assistant
 * writes wait in the request's sink until the batch stores them with the reply.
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
  ): Promise<SendMessageOutcome> {
    const parsed = sendMessageInputSchema.safeParse(input);

    if (!parsed.success) {
      return err(
        new InvalidMessageInput(
          parsed.error.issues[0]?.message ?? "Escreva um pedido antes de enviar.",
        ),
      );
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

    if (!claimed) return err(new ConversationPositionConflict());

    let result: SendMessageOutcome | undefined;

    try {
      result = await this.answer(context, parsed.data, today, until, signal);

      return result;
    } finally {
      if (!result?.isOk) {
        await conversations.releaseRequest(context.company.id, context.actor.userId, until);
      }
    }
  }

  private async answer(
    context: ActionContext<Company>,
    input: SendMessageParsedDto,
    today: string,
    claimUntil: Date,
    signal: AbortSignal | undefined,
  ): Promise<SendMessageOutcome> {
    const { position } = input;
    const sent = DiscoveryView.of(input.view.search, input.view.selection);

    const loaded = await this.dependencies.conversations.load(
      context.company.id,
      context.actor.userId,
      today,
    );

    if (loaded.usage.requests >= this.dailyLimit) {
      return err(new DailyRequestLimitReached());
    }

    if (position !== loaded.nextPosition) {
      return err(new ConversationPositionConflict());
    }

    const mode = await this.dependencies.preferences.modeOf(
      context.company.id,
      context.actor.userId,
    );

    const currentList = (
      await this.dependencies.listLotes.execute(
        { company: context.company, now: context.now },
        DiscoveryView.listing(sent),
      )
    ).match({ ok: (value) => value, err: (error: never) => error });

    // The wire is the browser's word: a lote the table does not list, or a place outside the
    // radius, is no selection (PRD rule 2), so no view action ever works on one.
    const view = DiscoveryView.prunePlaceSelection(
      DiscoveryView.pruneSelection(
        sent,
        currentList.groups.flatMap((group) => group.lotes.map((lote) => lote.id)),
      ),
      currentList.placeTree,
    );

    const messageId = crypto.randomUUID();

    const planned = await this.planTurn(context, input, messageId);

    if (!planned.isOk) return err(planned.error);

    const plan = planned.value;

    // The assistant's own comments and citations are written with this message, or not at all.
    const written = new RequestContextItems(messageId);

    const tools = new GuardedTools({
      catalogue: this.dependencies.catalogue,
      context,
      view,
      allowedKinds: ["read", "view", "context", "data"],
      mode,
      maxActions: this.maxActions,
      subrequestsSpent: subrequestsBeforeLoop(view) + plan.subrequests,
      subrequestLimit: this.dependencies.subrequestLimit ?? SUBREQUEST_LIMIT,
      unsent: written,
    });

    let loopResult;

    try {
      loopResult = await this.loop.run({
        conversation: loaded,
        turn: {
          company: context.company,
          now: context.now,
          view: view.search,
          currentList,
          text: plan.requestLine,
          sentContext: plan.sentContext,
        },
        tools,
        maxActions: this.maxActions,
        signal,
      });
    } catch (error) {
      if (signal?.aborted) return err(new RequestAborted());

      // Content-free: the error class only, as the runtime logs a provider failure.
      console.error(
        JSON.stringify({
          event: "assistant_loop_failed",
          errorClass: error instanceof Error ? error.name : "unknown",
        }),
      );
      await this.dependencies.alerts.send("assistant_model_failed");

      return err(new AssistantUnavailable());
    }

    if (signal?.aborted) return err(new RequestAborted());

    if (loopResult.outcome === "tooLarge") {
      return err(new ConversationTooLarge(loopResult.reply));
    }

    const alert =
      loopResult.unavailableReason === undefined ? null : ALERT_FOR[loopResult.unavailableReason];

    if (alert !== null) await this.dependencies.alerts.send(alert);

    if (loopResult.outcome === "unavailable" && loopResult.steps.length === 0) {
      return err(new AssistantUnavailable(loopResult.reply));
    }

    const conversationId = loaded.conversationId ?? crypto.randomUUID();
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
      confirmation: step.confirmation,
      dataChanges: storedDataChangesOf(step.dataChanges),
    }));

    const saved = await this.dependencies.conversations.saveTurn({
      companyId: context.company.id,
      ownerUserId: context.actor.userId,
      conversationId,
      createConversation: loaded.conversationId === null,
      message: {
        id: messageId,
        position,
        kind: plan.kind,
        text: plan.text,
        viewAtSend: view.search,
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
      contextItems: { added: [...plan.added, ...written.items()], sentIds: plan.sentIds },
      usageDay: today,
      claimUntil,
    });

    if (!saved.isOk) return err(saved.error);

    const finalView = tools.view() ?? view;

    return ok({
      view: viewDtoOf(finalView),
      screen: screenOpenedBy(storedSteps),
      nextPosition: position + 1,
      summarizedThrough:
        loopResult.compaction?.coversPosition ?? loaded.summary?.throughPosition ?? null,
      message: {
        id: messageId,
        position,
        kind: plan.kind,
        text: plan.text,
        createdAt: createdAt.toISOString(),
        reply: loopResult.reply,
        outcome: loopResult.outcome,
        steps: storedSteps.map(stepViewOf),
        nextRunPosition: 2,
      },
    });
  }

  /**
   * What the message carries: a request takes the unsent items the person sees (only those still
   * unsent and the person's), and a comment message takes its own comment and nothing else. The
   * sent context is rendered from the page's own views of the items, so a lote outside the radius
   * shows only what those views give.
   */
  private async planTurn(
    context: ActionContext<Company>,
    input: SendMessageParsedDto,
    messageId: string,
  ): Promise<Result<TurnPlan, CommentException>> {
    if ("comment" in input) {
      const prepared = await this.dependencies.comment.prepare(context, input.comment);

      if (!prepared.isOk) return err(prepared.error);

      const item = prepared.value.sendWith(messageId);
      const views = await this.dependencies.contextViews.viewsOf(context, [item]);

      return ok({
        kind: "comment",
        text: input.comment.text,
        requestLine: COMMENT_REQUEST_LINE,
        sentContext: renderSentContext(views),
        sentIds: [],
        added: [item],
        // The lote lookup of the check, and the one that renders the comment.
        subrequests: 2,
      });
    }

    // A request that attaches nothing makes no read for its items.
    if (input.itemIds.length === 0) {
      return ok({
        kind: "request",
        text: input.text,
        requestLine: input.text,
        sentContext: "",
        sentIds: [],
        added: [],
        subrequests: 0,
      });
    }

    const unsent = await this.dependencies.contexts.unsentOf(
      context.company.id,
      context.actor.userId,
    );

    const wanted = new Set(input.itemIds);
    const attached = unsent.filter((item) => wanted.has(item.id));

    const views =
      attached.length === 0 ? [] : await this.dependencies.contextViews.viewsOf(context, attached);

    return ok({
      kind: "request",
      text: input.text,
      requestLine: input.text,
      sentContext: renderSentContext(views),
      sentIds: attached.map((item) => item.id),
      added: [],
      // The unsent read, then the lote and concurso reads that render what is attached.
      subrequests: attached.length === 0 ? 1 : 3,
    });
  }
}
