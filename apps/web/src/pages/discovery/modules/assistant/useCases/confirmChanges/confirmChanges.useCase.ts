import { err, Exception, ok, type Result } from "@prumod/shared/model";
import type {
  Company,
  CompanyRepository,
} from "../../../../../../shared/modules/company/company.js";
import type { ActionCatalogue, ActionContext } from "../../../../../../shared/actions/actions.js";
import type {
  DiscoveryActionContext,
  DiscoveryView,
  ListLotesUseCase,
} from "../../../../../../shared/modules/discovery/discovery.js";
import { lisbonDate, viewDtoOf } from "../../../../../../shared/modules/discovery/discovery.js";
import type { AssistantRuntime } from "../../infra/outgoing/assistantRuntime/assistant.runtime.js";
import type { AssistantPreferenceRepository } from "../../repos/assistantPreference/assistantPreference.repository.js";
import type {
  ConversationRepository,
  StepAnswer,
} from "../../repos/conversation/conversation.repository.js";
import type { AssistantMode } from "../../domain/assistantMode.js";
import type { RecordedStep, StoredAssistantStep } from "../../domain/conversation.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import { AssistantLoop } from "../assistantLoop.js";
import { stepViewOf } from "../conversationView.js";
import { storedDataChangesOf } from "../storedDataChanges.js";
import { GuardedTools, SUBREQUEST_LIMIT } from "../guardedTools.js";
import { describeAnswer, ModelInput } from "../modelInput.js";
import { withRequestClaim } from "../requestClaim.js";
import { RequestContextItems } from "../requestContextItems.js";
import { requestViewOf, screenOpenedBy, subrequestsBeforeLoop } from "../requestView.js";
import { storedSteps } from "../storedHistory.js";
import type { SendMessageReply } from "../sendMessage/sendMessage.useCase.js";
import type { ConfirmChangesInputDto } from "./confirmChanges.schema.js";
import { ASSISTANT_UNAVAILABLE_NOW } from "../../domain/assistantUnavailable.js";

const DEFAULT_MAX_ACTIONS = 10;

/** The answers are not to the conversation's pending data changes: none is pending, or not these. */
export class ChangeNotPending extends Exception("ChangeNotPending")<{ message: string }> {
  constructor(message = "Essas alterações já não estão à espera de resposta.") {
    super({ message });
  }
}

export type ConfirmChangesException = ChangeNotPending | ConversationPositionConflict;

export type ConfirmChangesDependencies = {
  readonly conversations: ConversationRepository;
  readonly preferences: AssistantPreferenceRepository;
  /** Where a confirmation reads the company as it is when the change applies. */
  readonly companies: CompanyRepository;
  /** The listing the confirmation's view is checked against, as a send checks its own. */
  readonly listLotes: ListLotesUseCase;
  readonly catalogue: ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>;
  readonly runtime: AssistantRuntime;
  readonly modelInput?: ModelInput;
  readonly maxActions?: number;
  /** The Worker's subrequest limit; only a test lowers it. */
  readonly subrequestLimit?: number;
};

/**
 * What a send answers: the reply of the resumed request, the view it ends with and the screen it
 * opened, because the resumed run may act on the view and may write comments and citations.
 */
export type ConfirmChangesReply = SendMessageReply;

export type ConfirmChangesOutcome = Result<ConfirmChangesReply, ConfirmChangesException>;

type Answered = StepAnswer;

/**
 * Applies the data changes the person confirmed and continues the same request within its 10
 * actions (design «Assistant loop», «Confirmar?»). The pending steps and their inputs are the
 * stored ones: only the person's answers and the view they have come with the call. The resumed run
 * does what a send's run does: the view actions apply at once on that view, and the assistant may
 * comment and cite (the items wait unsent, written in this message). An answer to a step that is not
 * pending fails the whole call, so nothing applies twice. «Desligado» by now refuses a confirmed
 * change. The assistant's reply to the answers is stored even when the model is unavailable,
 * because the confirmed changes are already applied.
 */
export class ConfirmChangesUseCase {
  private readonly loop: AssistantLoop;
  private readonly maxActions: number;

  constructor(private readonly dependencies: ConfirmChangesDependencies) {
    this.loop = new AssistantLoop(
      dependencies.runtime,
      dependencies.modelInput ?? new ModelInput(),
    );
    this.maxActions = dependencies.maxActions ?? DEFAULT_MAX_ACTIONS;
  }

  async execute(
    context: ActionContext<Company>,
    input: ConfirmChangesInputDto,
    signal?: AbortSignal,
  ): Promise<ConfirmChangesOutcome> {
    return withRequestClaim(
      this.dependencies.conversations,
      context,
      (until) => this.answer(context, input, until, signal),
      { successEndsClaim: true },
    );
  }

  private async answer(
    context: ActionContext<Company>,
    input: ConfirmChangesInputDto,
    until: Date,
    signal: AbortSignal | undefined,
  ): Promise<ConfirmChangesOutcome> {
    const { conversations, preferences } = this.dependencies;

    const loaded = await conversations.load(
      context.company.id,
      context.actor.userId,
      lisbonDate(context.now),
    );

    const message = loaded.messages.at(-1);
    const lastRun = message?.runs.at(-1);

    if (message === undefined || lastRun === undefined) return err(new ChangeNotPending());

    const pending = lastRun.steps.filter((step) => step.confirmation === "pending");
    const answeredIds = new Set(input.answers.map((answer) => answer.stepId));

    // Every pending change is answered, once each, and nothing else.
    if (
      pending.length === 0 ||
      answeredIds.size !== input.answers.length ||
      pending.length !== answeredIds.size ||
      !pending.every((step) => answeredIds.has(step.id))
    ) {
      return err(new ChangeNotPending());
    }

    const runPosition = lastRun.position + 1;

    if (input.position !== runPosition) return err(new ConversationPositionConflict());

    const mode = await preferences.modeOf(context.company.id, context.actor.userId);

    const { view } = await requestViewOf(this.dependencies.listLotes, context, input.view);

    // The assistant's own comments and citations are written with the message they continue.
    const written = new RequestContextItems(message.id);

    const tools = new GuardedTools({
      catalogue: this.dependencies.catalogue,
      context,
      view,
      allowedKinds: ["read", "view", "context", "data"],
      mode,
      maxActions: this.maxActions,
      actionsRun: message.runs.reduce((total, run) => total + run.steps.length, 0),
      subrequestsSpent: subrequestsBeforeLoop(view),
      subrequestLimit: this.dependencies.subrequestLimit ?? SUBREQUEST_LIMIT,
      unsent: written,
    });

    const confirmedByStep = new Map(input.answers.map((each) => [each.stepId, each.confirmed]));

    const answered: Answered[] = [];

    // Each answer is stored as soon as its change has been applied, before the next change and
    // before the model resumes: a failure later on cannot leave an applied change shown as pending.
    for (const step of pending) {
      // The claim's lease is 3 minutes. A request that lost the conversation to another one writes
      // nothing more (a 409): the changes it already applied keep their stored outcome.
      tools.spend(1);

      if (!(await conversations.holdsClaim(context.company.id, context.actor.userId, until))) {
        return err(new ConversationPositionConflict());
      }

      const answer = await this.answerStep(
        tools,
        step,
        mode,
        confirmedByStep.get(step.id) === true,
      );

      await conversations.recordAnswer({
        companyId: context.company.id,
        ownerUserId: context.actor.userId,
        messageId: message.id,
        answer,
      });

      // The stored answer is one more write of the request.
      tools.spend(1);

      answered.push(answer);
    }

    // The resumed run reads and limits by the company as the applied changes left it: only an
    // edit of the company changes it.
    const editedCompany = pending.some(
      (step, index) =>
        step.action === "updateCompanyProfile" && answered[index]?.outcome === "applied",
    );

    if (editedCompany) await this.refreshCompany(tools);

    const answers = pending.map((step, index) =>
      describeAnswer({ action: step.action, ...answered[index]! }),
    );

    const finished = await this.loop
      .resume({ conversation: loaded, answers, tools, maxActions: this.maxActions, signal })
      .catch(() => ({
        outcome: "unavailable" as const,
        reply: ASSISTANT_UNAVAILABLE_NOW,
        steps: storedSteps(tools.steps()),
        modelMessages: [],
      }));

    const runSteps = finished.steps.map((step, index): StoredAssistantStep => ({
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

    const saved = await conversations.saveConfirmation({
      claimUntil: until,
      companyId: context.company.id,
      ownerUserId: context.actor.userId,
      messageId: message.id,
      run: {
        id: crypto.randomUUID(),
        position: runPosition,
        modelMessages: finished.modelMessages,
        outcome: finished.outcome,
        reply: finished.reply,
        createdAt: context.now,
      },
      steps: runSteps,
      contextItems: { added: written.items() },
    });

    if (!saved.isOk) return err(saved.error);

    const answeredById = new Map(answered.map((each) => [each.stepId, each]));

    const steps = [
      ...message.runs.flatMap((run) => run.steps).map((step) => withAnswer(step, answeredById)),
      ...runSteps,
    ];

    return ok({
      view: viewDtoOf(tools.view() ?? view),
      screen: screenOpenedBy(runSteps),
      nextPosition: loaded.nextPosition,
      summarizedThrough: loaded.summary?.throughPosition ?? null,
      message: {
        id: message.id,
        position: message.position,
        kind: message.kind,
        text: message.text,
        createdAt: message.createdAt.toISOString(),
        reply: finished.reply,
        outcome: finished.outcome,
        steps: steps.map(stepViewOf),
        nextRunPosition: runPosition + 1,
      },
    });
  }

  /** The company as it is now: another change, or another person's edit, may have altered it. */
  private async refreshCompany(tools: GuardedTools) {
    const { companies } = this.dependencies;
    const current = await companies.get(tools.companyId());

    if (current === undefined) throw new Error("The company of the conversation no longer exists.");

    tools.useCompany(current);
  }

  /** A confirmed change applies now, with its old value read now; a cancelled one stays as asked. */
  private async answerStep(
    tools: GuardedTools,
    step: StoredAssistantStep,
    mode: AssistantMode,
    confirmed: boolean,
  ): Promise<Answered> {
    if (!confirmed) {
      return {
        stepId: step.id,
        confirmation: "cancelled",
        outcome: step.outcome,
        reason: step.reason,
        effect: step.effect,
        dataChanges: step.dataChanges ?? [],
      };
    }

    // «Desligado» refuses the change without reading anything.
    if (mode !== "off") await this.refreshCompany(tools);

    const { step: applied }: { step: RecordedStep } = await tools.apply(step.action, step.input);

    return {
      stepId: step.id,
      confirmation: "confirmed",
      outcome: applied.outcome,
      reason: applied.reason,
      effect: applied.effect,
      dataChanges: storedDataChangesOf(applied.dataChanges) ?? [],
    };
  }
}

/** The step as the conversation now holds it, once its answer is stored. */
function withAnswer(
  step: StoredAssistantStep,
  answered: ReadonlyMap<string, Answered>,
): StoredAssistantStep {
  const answer = answered.get(step.id);

  return answer === undefined ? step : { ...step, ...answer };
}
