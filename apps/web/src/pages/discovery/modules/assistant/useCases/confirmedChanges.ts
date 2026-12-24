import { err, ok, type Result } from "@prumod/shared/model";
import type { RefusalReason } from "../../../../../shared/actions/actions.js";
import type { CompanyRepository } from "../../../../../shared/modules/company/company.js";
import type { AssistantMode } from "../domain/assistantMode.js";
import type {
  RecordedStep,
  StoredAssistantStep,
  StoredDataChange,
} from "../domain/conversation.js";
import type { LoadedConversationReadModel } from "../domain/loadedConversation.readModel.js";
import { ConversationPositionConflict } from "../domain/exceptions/conversationPositionConflict.exception.js";
import type {
  ConversationRepository,
  StepAnswer,
} from "../repos/conversation/conversation.repository.js";
import { dataChangesOffStep, type GuardedTools, type PreparedStep } from "./guardedTools.js";
import { storedDataChangesOf } from "./storedDataChanges.js";

export const WRITE_FAILED_EFFECT =
  "A alteração não foi guardada porque houve um erro ao gravá-la. Pode pedi-la de novo.";

export const CHANGED_MEANWHILE_EFFECT =
  "Não foi possível saber se a alteração ficou guardada, porque os dados mudaram entretanto.";

export type ConfirmedChangesRepositories = {
  readonly conversations: ConversationRepository;
  readonly companies: CompanyRepository;
};

export type AnswerTarget = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly messageId: string;
  readonly claimUntil: Date;
};

export type UnfinishedStep = Pick<
  StoredAssistantStep,
  "id" | "action" | "input" | "outcome" | "reason" | "effect" | "dataChanges"
>;

export type NotWritten = "write" | "refuse";

export function confirmedAnswer(stepId: string, step: RecordedStep): StepAnswer {
  return {
    stepId,
    confirmation: "confirmed",
    outcome: step.outcome,
    reason: step.reason,
    effect: step.effect,
    dataChanges: storedDataChangesOf(step.dataChanges) ?? [],
  };
}

export class ConfirmedChanges {
  constructor(
    private readonly repositories: ConfirmedChangesRepositories,
    private readonly tools: GuardedTools,
    private readonly target: AnswerTarget,
  ) {}

  async record(answer: StepAnswer): Promise<Result<StepAnswer, ConversationPositionConflict>> {
    this.tools.spend(1);

    const stored = await this.repositories.conversations.recordAnswer({ ...this.target, answer });

    return stored ? ok(answer) : err(new ConversationPositionConflict());
  }

  async write(
    step: Pick<StoredAssistantStep, "id" | "action" | "input">,
    prepared: PreparedStep & { readonly write: () => Promise<void> },
  ): Promise<Result<StepAnswer, ConversationPositionConflict>> {
    const planned = confirmedAnswer(step.id, prepared.step);
    const intent = await this.record({ ...planned, confirmation: "applying" });

    if (!intent.isOk) return intent;

    try {
      await prepared.write();
    } catch (error) {
      await this.settle(
        { ...intent.value, id: step.id, action: step.action, input: step.input },
        "refuse",
      ).catch(() => undefined);

      throw error;
    }

    this.tools.spend(1);
    await this.repositories.conversations.recordOutcome({
      companyId: this.target.companyId,
      ownerUserId: this.target.ownerUserId,
      messageId: this.target.messageId,
      answer: { ...planned, confirmation: "confirmed" },
    });

    return ok(planned);
  }

  async settle(
    step: UnfinishedStep,
    notWritten: NotWritten,
    mode: AssistantMode = "confirm",
  ): Promise<Result<StepAnswer, ConversationPositionConflict>> {
    const planned = step.dataChanges ?? [];

    await useCurrentCompany(this.repositories.companies, this.tools);

    const now = await this.tools.prepare(step.action, step.input);

    if (now.write === undefined) {
      return this.record(
        now.step.reason === "nothingToChange"
          ? {
              stepId: step.id,
              confirmation: "confirmed",
              outcome: step.outcome,
              reason: step.reason,
              effect: step.effect,
              dataChanges: planned,
            }
          : this.refusal(step, "changedMeanwhile", CHANGED_MEANWHILE_EFFECT),
      );
    }

    if (!sameChanges(storedDataChangesOf(now.step.dataChanges) ?? [], planned)) {
      return this.record(this.refusal(step, "changedMeanwhile", CHANGED_MEANWHILE_EFFECT));
    }

    if (notWritten === "refuse") {
      return this.record(this.refusal(step, "writeFailed", WRITE_FAILED_EFFECT));
    }

    if (mode === "off") {
      return this.record(confirmedAnswer(step.id, dataChangesOffStep(step.action, step.input)));
    }

    return this.write(step, { ...now, write: now.write });
  }

  private refusal(step: UnfinishedStep, reason: RefusalReason, effect: string): StepAnswer {
    return {
      stepId: step.id,
      confirmation: "confirmed",
      outcome: "refused",
      reason,
      effect,
      dataChanges: step.dataChanges ?? [],
    };
  }
}

export function unsettledChanges(loaded: LoadedConversationReadModel) {
  return loaded.messages.flatMap((message) =>
    message.runs.flatMap((run) =>
      run.steps
        .filter((step) => step.confirmation === "applying")
        .map((step) => ({ messageId: message.id, step })),
    ),
  );
}

export async function settledConversation(
  repositories: ConfirmedChangesRepositories,
  tools: GuardedTools,
  loaded: LoadedConversationReadModel,
  request: Omit<AnswerTarget, "messageId"> & { readonly mode: AssistantMode },
): Promise<Result<LoadedConversationReadModel, ConversationPositionConflict>> {
  const { mode, ...claim } = request;

  const unfinished = unsettledChanges(loaded);

  if (unfinished.length === 0) return ok(loaded);

  const settled = new Map<string, StepAnswer>();

  for (const { messageId, step } of unfinished) {
    const changes = new ConfirmedChanges(repositories, tools, { ...claim, messageId });
    const answer = await changes.settle(step, "write", mode);

    if (!answer.isOk) return err(answer.error);

    settled.set(step.id, answer.value);
  }

  const withAnswer = (step: StoredAssistantStep): StoredAssistantStep => {
    const answer = settled.get(step.id);

    return answer === undefined ? step : { ...step, ...answer };
  };

  return ok({
    ...loaded,
    messages: loaded.messages.map((message) => ({
      ...message,
      runs: message.runs.map((run) => ({ ...run, steps: run.steps.map(withAnswer) })),
    })),
  });
}

export async function useCurrentCompany(companies: CompanyRepository, tools: GuardedTools) {
  const current = await companies.get(tools.companyId());

  if (current === undefined) throw new Error("The company of the conversation no longer exists.");

  tools.useCompany(current);
}

function sameChanges(
  one: readonly StoredDataChange[],
  other: readonly StoredDataChange[],
): boolean {
  return canonicalJson(one) === canonicalJson(other);
}

function canonicalJson(changes: readonly StoredDataChange[]): string {
  const values = changes.map(({ entity, entityId, field, oldValue, newValue }) => ({
    entity,
    entityId,
    field,
    oldValue,
    newValue,
  }));

  return JSON.stringify(values, (_key, nested) =>
    nested instanceof Object && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([one], [other]) => (one < other ? -1 : 1)))
      : nested,
  );
}
