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

/** What a confirmed change whose write failed says: nothing was changed. */
export const WRITE_FAILED_EFFECT =
  "A alteração não foi guardada porque houve um erro ao gravá-la. Pode pedi-la de novo.";

/** What a confirmed change says when its write may not have finished and the data changed since. */
export const CHANGED_MEANWHILE_EFFECT =
  "Não foi possível saber se a alteração ficou guardada, porque os dados mudaram entretanto.";

/** Where a request stores its answers, and reads the company it settles a change against. */
export type ConfirmedChangesRepositories = {
  readonly conversations: ConversationRepository;
  readonly companies: CompanyRepository;
};

/** The person's message whose answers a request stores, and the claim the request holds. */
export type AnswerTarget = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly messageId: string;
  readonly claimUntil: Date;
};

/** A step that an earlier write left `applying`: its action, input and planned outcome. */
export type UnfinishedStep = Pick<
  StoredAssistantStep,
  "id" | "action" | "input" | "outcome" | "reason" | "effect" | "dataChanges"
>;

/** What to do with an unfinished change that was never written. */
export type NotWritten = "write" | "refuse";

/** The answer that records a step's outcome as the person's confirmed change. */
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

/**
 * Writes and records the person's answers to data changes (design «Confirmar?»). A confirmed
 * change is recorded `applying`, with the outcome it is planned to have, before it is written, and
 * that record is the request's claim check: a request that lost the conversation writes nothing.
 * The write's outcome then replaces it. A change left `applying` by a request that failed or
 * stopped between the two is settled by the next request against the data as it is now. Each
 * record is one write of the request, counted on its tools.
 */
export class ConfirmedChanges {
  constructor(
    private readonly repositories: ConfirmedChangesRepositories,
    private readonly tools: GuardedTools,
    private readonly target: AnswerTarget,
  ) {}

  /** Stores an answer that writes nothing; a conflict when the claim is no longer the request's. */
  async record(answer: StepAnswer): Promise<Result<StepAnswer, ConversationPositionConflict>> {
    this.tools.spend(1);

    const stored = await this.repositories.conversations.recordAnswer({ ...this.target, answer });

    return stored ? ok(answer) : err(new ConversationPositionConflict());
  }

  /**
   * Writes a prepared change of the step `stepId`: its planned outcome first, as `applying`, then
   * the change, then the outcome. A write that fails is settled at once, so the step does not stay
   * `applying`, and its error goes on.
   */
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
      // The step must not stay `applying` when this request can tell what the write did. When even
      // that fails, the next request settles it, and the write's own error is the one thrown.
      await this.settle(
        { ...intent.value, id: step.id, action: step.action, input: step.input },
        "refuse",
      ).catch((settleError: Error) => {
        console.error(
          JSON.stringify({ event: "assistant_settle_failed", errorClass: settleError.name }),
        );
      });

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

  /**
   * Settles a change that a write left `applying`, against the data as it is now: written
   * (the data holds the new value) keeps the planned outcome, so nothing is written twice; never
   * written (the data still holds the old value) is written now, or refused when `notWritten` says
   * so or «Desligado» is on; anything else is refused, because nobody can tell what happened.
   */
  async settle(
    step: UnfinishedStep,
    notWritten: NotWritten,
    mode: AssistantMode = "confirm",
  ): Promise<Result<StepAnswer, ConversationPositionConflict>> {
    const planned = step.dataChanges ?? [];

    // The company as it is now: the change itself may be what made it so.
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

  /** A confirmed change that was not applied, with the values it was planned to change. */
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

/**
 * The changes of the conversation that an earlier request left `applying`, each with the message it
 * belongs to, the oldest message first (`loaded.messages` is in position order).
 */
export function unsettledChanges(loaded: LoadedConversationReadModel) {
  return loaded.messages.flatMap((message) =>
    message.runs.flatMap((run) =>
      run.steps
        .filter((step) => step.confirmation === "applying")
        .map((step) => ({ messageId: message.id, step })),
    ),
  );
}

/**
 * The conversation once the changes its messages left `applying` are settled, the oldest message
 * first. A later message can be stored while an earlier change still waits for its outcome (review
 * E, finding 2), so every message is settled, not only the last. A new request settles them before
 * the model reads the conversation, so the model reads what they did.
 */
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

/**
 * Makes the tools act for the company as it is now, not as the request found it: another change, or
 * another person's edit, may have altered it.
 */
export async function useCurrentCompany(companies: CompanyRepository, tools: GuardedTools) {
  const current = await companies.get(tools.companyId());

  if (current === undefined) throw new Error("The company of the conversation no longer exists.");

  tools.useCompany(current);
}

/** The same fields, each from the same old value to the same new one. */
function sameChanges(
  one: readonly StoredDataChange[],
  other: readonly StoredDataChange[],
): boolean {
  return canonicalJson(one) === canonicalJson(other);
}

/**
 * The changes' fields and values as JSON, each object's keys in order: a stored value comes back
 * from `jsonb`, which orders an object's keys its own way.
 */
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
