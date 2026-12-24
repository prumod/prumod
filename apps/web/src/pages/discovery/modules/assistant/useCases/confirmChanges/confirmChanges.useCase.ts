import { describeError, Log } from "@prumod/shared/log";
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
import type { StoredAssistantStep } from "../../domain/conversation.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import { AssistantLoop } from "../assistantLoop.js";
import { stepViewOf } from "../conversationView.js";
import { storedDataChangesOf } from "../storedDataChanges.js";
import { ConfirmedChanges, confirmedAnswer, useCurrentCompany } from "../confirmedChanges.js";
import { dataChangesOffStep, GuardedTools, SUBREQUEST_LIMIT } from "../guardedTools.js";
import { describeAnswer, ModelInput } from "../modelInput.js";
import { withRequestClaim } from "../requestClaim.js";
import { RequestContextItems } from "../requestContextItems.js";
import { requestViewOf, screenOpenedBy, subrequestsBeforeLoop } from "../requestView.js";
import { storedSteps } from "../storedHistory.js";
import type { SendMessageReply } from "../sendMessage/sendMessage.useCase.js";
import type { ConfirmChangesInputDto } from "./confirmChanges.schema.js";
import { ASSISTANT_UNAVAILABLE_NOW } from "../../domain/assistantUnavailable.js";

const DEFAULT_MAX_ACTIONS = 10;

export class ChangeNotPending extends Exception("ChangeNotPending")<{ message: string }> {
  constructor(message = "Essas alterações já não estão à espera de resposta.") {
    super({ message });
  }
}

export type ConfirmChangesException = ChangeNotPending | ConversationPositionConflict;

export type ConfirmChangesDependencies = {
  readonly conversations: ConversationRepository;
  readonly preferences: AssistantPreferenceRepository;
  readonly companies: CompanyRepository;
  readonly listLotes: ListLotesUseCase;
  readonly catalogue: ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>;
  readonly runtime: AssistantRuntime;
  readonly modelInput?: ModelInput;
  readonly log?: Log;
  readonly maxActions?: number;
  readonly subrequestLimit?: number;
};

export type ConfirmChangesReply = SendMessageReply;

export type ConfirmChangesOutcome = Result<ConfirmChangesReply, ConfirmChangesException>;

type Answered = StepAnswer;

export class ConfirmChangesUseCase {
  private readonly loop: AssistantLoop;
  private readonly maxActions: number;
  private readonly log: Log;

  constructor(private readonly dependencies: ConfirmChangesDependencies) {
    this.loop = new AssistantLoop(
      dependencies.runtime,
      dependencies.modelInput ?? new ModelInput(),
    );
    this.maxActions = dependencies.maxActions ?? DEFAULT_MAX_ACTIONS;
    this.log = dependencies.log ?? new Log();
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

    const unfinished = lastRun.steps.filter(
      (step) => step.confirmation === "pending" || step.confirmation === "applying",
    );

    const unfinishedIds = new Set(unfinished.map((step) => step.id));
    const answeredIds = new Set(input.answers.map((answer) => answer.stepId));

    if (
      unfinished.length === 0 ||
      answeredIds.size !== input.answers.length ||
      !input.answers.every((answer) => unfinishedIds.has(answer.stepId)) ||
      !unfinished.every((step) => step.confirmation === "applying" || answeredIds.has(step.id))
    ) {
      return err(new ChangeNotPending());
    }

    const runPosition = lastRun.position + 1;

    if (input.position !== runPosition) return err(new ConversationPositionConflict());

    const mode = await preferences.modeOf(context.company.id, context.actor.userId);

    const { view } = await requestViewOf(this.dependencies.listLotes, context, input.view);

    const written = new RequestContextItems(message.id);

    const tools = new GuardedTools({
      catalogue: this.dependencies.catalogue,
      context,
      view,
      allowedKinds: ["read", "view", "context", "data"],
      mode,
      maxActions: this.maxActions,
      earlierSteps: message.runs.flatMap((run) => run.steps),
      subrequestsSpent: subrequestsBeforeLoop(view),
      subrequestLimit: this.dependencies.subrequestLimit ?? SUBREQUEST_LIMIT,
      unsent: written,
    });

    const confirmedByStep = new Map(input.answers.map((each) => [each.stepId, each.confirmed]));

    const changes = new ConfirmedChanges(this.dependencies, tools, {
      companyId: context.company.id,
      ownerUserId: context.actor.userId,
      messageId: message.id,
      claimUntil: until,
    });

    const answered: Answered[] = [];

    for (const step of unfinished) {
      const answer =
        step.confirmation === "applying"
          ? await changes.settle(step, "write", mode)
          : await this.answerStep(
              changes,
              tools,
              step,
              mode,
              confirmedByStep.get(step.id) === true,
            );

      if (!answer.isOk) return err(answer.error);

      answered.push(answer.value);
    }

    const editedCompany = unfinished.some(
      (step, index) =>
        step.action === "updateCompanyProfile" && answered[index]?.outcome === "applied",
    );

    if (editedCompany) await this.refreshCompany(tools);

    const answers = unfinished.map((step, index) =>
      describeAnswer({ action: step.action, ...answered[index]! }),
    );

    const finished = await this.loop
      .resume({ conversation: loaded, answers, tools, maxActions: this.maxActions, signal })
      .catch((cause: unknown) => {
        if (!signal?.aborted)
          this.log.error("assistant_loop_failed", { call: "confirm", ...describeError(cause) });

        return {
          outcome: "unavailable" as const,
          reply: ASSISTANT_UNAVAILABLE_NOW,
          steps: storedSteps(tools.steps()),
          modelMessages: [],
        };
      });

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
      refusedByGuard: step.refusedByGuard,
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

  private refreshCompany(tools: GuardedTools) {
    return useCurrentCompany(this.dependencies.companies, tools);
  }

  private async answerStep(
    changes: ConfirmedChanges,
    tools: GuardedTools,
    step: StoredAssistantStep,
    mode: AssistantMode,
    confirmed: boolean,
  ): Promise<Result<Answered, ConversationPositionConflict>> {
    if (!confirmed) {
      return changes.record({
        stepId: step.id,
        confirmation: "cancelled",
        outcome: step.outcome,
        reason: step.reason,
        effect: step.effect,
        dataChanges: step.dataChanges ?? [],
      });
    }

    if (mode === "off") {
      return changes.record(confirmedAnswer(step.id, dataChangesOffStep(step.action, step.input)));
    }

    await this.refreshCompany(tools);

    const prepared = await tools.prepare(step.action, step.input);

    if (prepared.write === undefined)
      return changes.record(confirmedAnswer(step.id, prepared.step));

    return changes.write(step, { ...prepared, write: prepared.write });
  }
}

function withAnswer(
  step: StoredAssistantStep,
  answered: ReadonlyMap<string, Answered>,
): StoredAssistantStep {
  const answer = answered.get(step.id);

  return answer === undefined ? step : { ...step, ...answer };
}
