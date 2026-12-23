import { describeError, Log } from "@prumod/shared/log";
import { err, Exception, ok, type Result } from "@prumod/shared/model";
import type {
  Company,
  CompanyRepository,
} from "../../../../../../shared/modules/company/company.js";
import type { ActionCatalogue, ActionContext } from "../../../../../../shared/actions/actions.js";
import {
  DiscoveryView,
  lisbonDate,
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
import type { AssistantMode } from "../../domain/assistantMode.js";
import type { LoadedConversationReadModel } from "../../domain/loadedConversation.readModel.js";
import { AssistantLoop } from "../assistantLoop.js";
import type { ConversationRepository } from "../../repos/conversation/conversation.repository.js";
import type { AssistantPreferenceRepository } from "../../repos/assistantPreference/assistantPreference.repository.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { ConversationMessageView, StoredAssistantStep } from "../../domain/conversation.js";
import { stepViewOf } from "../conversationView.js";
import { storedDataChangesOf } from "../storedDataChanges.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import { settledConversation, unsettledChanges, useCurrentCompany } from "../confirmedChanges.js";
import { GuardedTools, SUBREQUEST_LIMIT } from "../guardedTools.js";
import { ModelInput } from "../modelInput.js";
import { withRequestClaim } from "../requestClaim.js";
import { RequestContextItems } from "../requestContextItems.js";
import { requestViewOf, screenOpenedBy, subrequestsBeforeLoop } from "../requestView.js";
import { COMMENT_REQUEST_LINE, renderSentContext } from "../sentContext.js";
import type { CommentUseCase, CommentException } from "../comment/comment.useCase.js";
import type { GetContextUseCase } from "../getContext/getContext.useCase.js";
import {
  isStandaloneQuestion,
  parseSendMessageInput,
  type SendMessageInputDto,
  type SendMessageParsedDto,
} from "./sendMessage.schema.js";
import { ASSISTANT_UNAVAILABLE_NOW } from "../../domain/assistantUnavailable.js";

/** The requests a person may make to the assistant in a Lisbon day, unless the stage sets another number. */
export const DEFAULT_DAILY_REQUESTS = 20;

const DEFAULT_MAX_ACTIONS = 10;

/**
 * How long a request holds its person's conversation if it never saves or releases it (a crash):
 * longer than a full 10-action run, short enough that the person is not blocked for long.
 */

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
  constructor(message = ASSISTANT_UNAVAILABLE_NOW) {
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
  /** Where a request reads the company before it settles a change an earlier confirmation left unfinished. */
  readonly companies: CompanyRepository;
  readonly preferences: AssistantPreferenceRepository;
  readonly contexts: ContextItemRepository;
  readonly comment: CommentUseCase;
  readonly contextViews: GetContextUseCase;
  readonly alerts: AlertClient;
  readonly listLotes: ListLotesUseCase;
  readonly catalogue: ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>;
  readonly runtime: AssistantRuntime;
  readonly modelInput?: ModelInput;
  /** The request's log; without one, the lines carry no request id. */
  readonly log?: Log;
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

/** A send's reply: whether it settled an earlier change, so the data the page shows may have changed. */
export type SendMessageSent = SendMessageReply & { readonly changedData: boolean };

export type SendMessageOutcome = Result<SendMessageSent, SendMessageException>;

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
  private readonly log: Log;

  constructor(private readonly dependencies: SendMessageDependencies) {
    this.loop = new AssistantLoop(
      dependencies.runtime,
      dependencies.modelInput ?? new ModelInput(),
    );
    this.dailyLimit = dependencies.dailyLimit ?? DEFAULT_DAILY_REQUESTS;
    this.maxActions = dependencies.maxActions ?? DEFAULT_MAX_ACTIONS;
    this.log = dependencies.log ?? new Log();
  }

  async execute(
    context: ActionContext<Company>,
    input: SendMessageInputDto,
    signal?: AbortSignal,
  ): Promise<SendMessageOutcome> {
    const parsed = parseSendMessageInput(input);

    if (!parsed.success) {
      return err(
        new InvalidMessageInput(
          parsed.error.issues[0]?.message ?? "Escreva um pedido antes de enviar.",
        ),
      );
    }

    const today = lisbonDate(context.now);

    return withRequestClaim(
      this.dependencies.conversations,
      context,
      (until) => this.answer(context, parsed.data, today, until, signal),
      { successEndsClaim: true },
    );
  }

  private async answer(
    context: ActionContext<Company>,
    input: SendMessageParsedDto,
    today: string,
    claimUntil: Date,
    signal: AbortSignal | undefined,
  ): Promise<SendMessageOutcome> {
    const loaded = await this.dependencies.conversations.load(
      context.company.id,
      context.actor.userId,
      today,
    );

    if (loaded.usage.requests >= this.dailyLimit) {
      return err(new DailyRequestLimitReached());
    }

    if (input.position !== loaded.nextPosition) {
      return err(new ConversationPositionConflict());
    }

    const mode = await this.dependencies.preferences.modeOf(
      context.company.id,
      context.actor.userId,
    );

    // A confirmed change an earlier confirmation left unfinished is settled first, so the listing and
    // the turn block read the company as the settled change left it (design «Confirmar?»; review E,
    // finding 3). The reads that settling makes count toward the loop's budget.
    const recovering = unsettledChanges(loaded).length > 0;

    const settling = new GuardedTools({
      catalogue: this.dependencies.catalogue,
      context,
      mode,
      maxActions: this.maxActions,
      subrequestLimit: this.dependencies.subrequestLimit ?? SUBREQUEST_LIMIT,
    });

    const settled = await settledConversation(this.dependencies, settling, loaded, {
      companyId: context.company.id,
      ownerUserId: context.actor.userId,
      claimUntil,
      mode,
    });

    if (!settled.isOk) return err(settled.error);

    // The company as the settled changes left it: a change written just now is not in the company the
    // settle read before it wrote.
    if (recovering) await useCurrentCompany(this.dependencies.companies, settling);

    return this.runTurn({ ...context, company: settling.company() }, input, signal, {
      conversation: settled.value,
      mode,
      recovering,
      subrequests: settling.subrequests(),
      today,
      claimUntil,
    });
  }

  /** A shared guest can ask one question without claiming, reading or saving any conversation. */
  async answerOnce(
    context: ActionContext<Company>,
    input: SendMessageParsedDto,
    signal?: AbortSignal,
  ): Promise<SendMessageOutcome> {
    if (!isStandaloneQuestion(input)) return err(new InvalidMessageInput());

    return this.runTurn(context, input, signal);
  }

  private async runTurn(
    current: ActionContext<Company>,
    input: SendMessageParsedDto,
    signal: AbortSignal | undefined,
    claim?: {
      conversation: LoadedConversationReadModel;
      mode: AssistantMode;
      recovering: boolean;
      subrequests: number;
      today: string;
      claimUntil: Date;
    },
  ): Promise<SendMessageOutcome> {
    const { position } = input;

    const loaded = claim?.conversation ?? {
      conversationId: null,
      summary: null,
      messages: [],
      nextPosition: 1,
      usage: { day: lisbonDate(current.now), requests: 0 },
    };

    const { view, currentList } = await requestViewOf(
      this.dependencies.listLotes,
      current,
      input.view,
    );

    const messageId = crypto.randomUUID();

    const planned = await this.planTurn(current, input, messageId);

    if (!planned.isOk) return err(planned.error);

    const plan = planned.value;

    // The assistant's own comments and citations are written with this message, or not at all.
    const written = new RequestContextItems(messageId);

    const tools = new GuardedTools({
      catalogue: this.dependencies.catalogue,
      context: current,
      view,
      allowedKinds: claim ? ["read", "view", "context", "data"] : ["read", "view"],
      mode: claim?.mode ?? "off",
      restrictedActionEffect: claim ? undefined : "Esta demonstração é só de leitura.",
      maxActions: this.maxActions,
      subrequestsSpent: subrequestsBeforeLoop(view) + plan.subrequests + (claim?.subrequests ?? 0),
      subrequestLimit: this.dependencies.subrequestLimit ?? SUBREQUEST_LIMIT,
      unsent: written,
    });

    let loopResult;

    try {
      loopResult = await this.loop.run({
        conversation: loaded,
        turn: {
          company: current.company,
          now: current.now,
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

      // Content-free: the error's classes only, as the runtime logs a provider failure.
      this.log.error("assistant_loop_failed", { call: "send", ...describeError(error) });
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

    const createdAt = current.now;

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
      refusedByGuard: step.refusedByGuard,
    }));

    const finalView = tools.view() ?? view;

    const reply: SendMessageSent = {
      view: viewDtoOf(finalView),
      screen: screenOpenedBy(storedSteps),
      nextPosition: claim ? position + 1 : 1,
      summarizedThrough:
        loopResult.compaction?.coversPosition ?? loaded.summary?.throughPosition ?? null,
      changedData: claim?.recovering ?? false,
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
    };

    if (!claim) return ok(reply);

    const saved = await this.dependencies.conversations.saveTurn({
      companyId: current.company.id,
      ownerUserId: current.actor.userId,
      conversationId: loaded.conversationId ?? crypto.randomUUID(),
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
        id: crypto.randomUUID(),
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
      usageDay: claim.today,
      claimUntil: claim.claimUntil,
    });

    if (!saved.isOk) return err(saved.error);

    return ok(reply);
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
