import type {
  AssistantRuntime,
  AssistantUnavailableReason,
} from "../infra/outgoing/assistantRuntime/assistant.runtime.js";
import { ASSISTANT_UNAVAILABLE_NOW } from "../domain/assistantUnavailable.js";
import type { AssistantModelMessage, RecordedStep } from "../domain/conversation.js";
import type { LoadedConversationReadModel } from "../domain/loadedConversation.readModel.js";
import type { ActionsExhaustedBy, GuardedTools } from "./guardedTools.js";
import {
  ModelInput,
  type BuiltModelInput,
  type CompactionSummary,
  type ModelTurnInput,
} from "./modelInput.js";
import { storedModelMessages, storedSteps } from "./storedHistory.js";

export type AssistantLoopInput = {
  readonly conversation: LoadedConversationReadModel;
  readonly turn: ModelTurnInput;
  readonly tools: GuardedTools;
  readonly maxActions: number;
  readonly signal?: AbortSignal;
};

export type AssistantLoopOutput =
  | {
      readonly outcome: "tooLarge";
      readonly reply: string;
      readonly steps: readonly RecordedStep[];
      readonly turnInput: string;
      readonly modelMessages: readonly AssistantModelMessage[];
    }
  | {
      readonly outcome: "completed" | "awaitingConfirmation" | "unavailable";
      readonly reply: string;
      readonly steps: readonly RecordedStep[];
      readonly turnInput: string;
      readonly modelMessages: readonly AssistantModelMessage[];
      /** The summary this request wrote, to store with the turn; absent when no compaction ran. */
      readonly compaction?: CompactionSummary;
      /** Why the model did not answer; set only when the outcome is unavailable. */
      readonly unavailableReason?: AssistantUnavailableReason;
    };

/** The summarising call and its one retry, counted for GuardedTools' subrequest budget. */
const SUMMARIZE_SUBREQUESTS = 2;

/** What the panel says while a data change waits for the person (PRD story 45). */
export const CONFIRM_QUESTION = "Confirmar?";

/** What the loop needs to continue a request after the person answered its pending changes. */
export type AssistantResumeInput = {
  readonly conversation: LoadedConversationReadModel;
  /** Prumod's account of each answer, in order. */
  readonly answers: readonly string[];
  readonly tools: GuardedTools;
  readonly maxActions: number;
  readonly signal?: AbortSignal;
};

/** The limit that ended the tool calls, as the reply names it. */
const LIMIT_NAME: Readonly<Record<ActionsExhaustedBy, string>> = {
  actionLimit: "o limite de 10 ações",
  subrequestLimit: "o limite de pedidos externos",
};

/**
 * The reply when the final step wrote no text: what ran, the limit that ended the tool calls, and
 * what that limit left undone (the calls it refused, and the rest of the request).
 */
function limitReply(
  exhaustedBy: ActionsExhaustedBy,
  ran: number,
  steps: readonly RecordedStep[],
): string {
  const left = steps.filter((step) => step.reason === "actionLimit").length;

  const done =
    ran === 0
      ? "Não fiz nenhuma ação."
      : `Fiz ${ran === 1 ? "1 ação" : `${ran} ações`}, que os passos acima mostram.`;

  return `${done} Atingi ${LIMIT_NAME[exhaustedBy]} neste pedido, por isso ${undoneText(left)}.`;
}

/** What the limit left undone, given the number of calls it refused. */
function undoneText(refused: number): string {
  if (refused === 0) return "não fiz mais nenhuma ação, e o que faltava do pedido ficou por fazer";

  if (refused === 1) return "1 ação pedida ficou por fazer, e com ela o resto do pedido";

  return `${refused} ações pedidas ficaram por fazer, e com elas o resto do pedido`;
}

/**
 * Private coordinator of one assistant request (design «Assistant loop», A18):
 * builds the model input, enforces the per-turn token limit, compacts the older conversation
 * with one tool-less `summarize` call when the input passes the threshold, invokes
 * AssistantRuntime with GuardedTools (which writes the final reply with tool calls off once no action
 * is left), and says what ran and what the limit left undone when that reply is empty. The
 * summarising call is not an action: it does not count in the 10.
 */
export class AssistantLoop {
  constructor(
    private readonly runtime: AssistantRuntime,
    private readonly modelInput: ModelInput = new ModelInput(),
  ) {}

  async run(input: AssistantLoopInput): Promise<AssistantLoopOutput> {
    const plain = this.modelInput.build(input.conversation, input.turn);

    if (plain.turnTokens > ModelInput.MAX_TURN_TOKENS) {
      return {
        outcome: "tooLarge",
        reply: "O contexto é demasiado grande: retire comentários ou citações.",
        steps: [],
        turnInput: plain.turnInput,
        modelMessages: [],
      };
    }

    const compacted = await this.compact(input);

    if (compacted.kind === "unavailable") {
      return {
        outcome: "unavailable",
        unavailableReason: compacted.reason,
        reply: compacted.reply,
        steps: [],
        turnInput: plain.turnInput,
        modelMessages: [],
      };
    }

    const { compaction } = compacted;

    const built =
      compaction === undefined
        ? plain
        : this.modelInput.build(input.conversation, input.turn, compaction);

    const finished = await this.answer(built, input);

    return { ...finished, turnInput: built.turnInput, compaction };
  }

  /**
   * Continues a request after the person answered its pending data changes, within the same
   * actions. There is no new turn input, and no compaction: the conversation is the one the
   * request already used.
   */
  async resume(input: AssistantResumeInput) {
    return this.answer(this.modelInput.resume(input.conversation, input.answers), input);
  }

  /**
   * The model's run over a built input, as it is stored: no call and no step keeps the content of
   * a context action (see `storedHistory`), so an unsent item's text never reaches a later turn.
   */
  private async answer(
    built: Pick<BuiltModelInput, "instructions" | "messages">,
    input: Pick<AssistantLoopInput, "tools" | "maxActions" | "signal">,
  ) {
    const finished = await this.runModel(built, input);

    return {
      ...finished,
      steps: storedSteps(finished.steps),
      modelMessages: storedModelMessages(finished.modelMessages),
    };
  }

  /** The model's run over a built input, then the final tool-less reply if the actions ran out. */
  private async runModel(
    built: Pick<BuiltModelInput, "instructions" | "messages">,
    input: Pick<AssistantLoopInput, "tools" | "maxActions" | "signal">,
  ) {
    const result = await this.runtime.run({
      instructions: built.instructions,
      messages: built.messages,
      tools: input.tools,
      // Second net in the framework: the actions left + 1 refusal + 1 final text step.
      maxSteps: input.tools.remainingActions() + 2,
      signal: input.signal,
    });

    if (result.outcome === "unavailable") {
      return {
        outcome: "unavailable" as const,
        unavailableReason: result.unavailableReason ?? "error",
        reply: result.reply,
        steps: input.tools.steps(),
        modelMessages: result.modelMessages,
      };
    }

    if (result.outcome === "awaitingConfirmation") {
      return {
        outcome: "awaitingConfirmation" as const,
        reply: CONFIRM_QUESTION,
        steps: input.tools.steps(),
        modelMessages: result.modelMessages,
      };
    }

    const reply = result.reply.trim();
    const exhaustedBy = input.tools.exhaustedBy();
    const steps = input.tools.steps();

    return {
      outcome: "completed" as const,
      reply:
        reply.length === 0 && exhaustedBy !== null
          ? limitReply(exhaustedBy, input.tools.actionsRun(), steps)
          : reply,
      steps,
      modelMessages: result.modelMessages,
    };
  }

  /**
   * Summarises the older conversation when the input would pass the threshold. When the call
   * fails or writes no text, the request stops before the model answers it and stores nothing.
   */
  private async compact(input: AssistantLoopInput): Promise<
    | { readonly kind: "done"; readonly compaction?: CompactionSummary }
    | {
        readonly kind: "unavailable";
        readonly reply: string;
        readonly reason: AssistantUnavailableReason;
      }
  > {
    const plan = this.modelInput.planCompaction(input.conversation, input.turn);

    if (plan === null) return { kind: "done" };

    input.tools.spend(SUMMARIZE_SUBREQUESTS);

    const summarized = await this.runtime.summarize({ ...plan.request, signal: input.signal });

    if (summarized.outcome === "unavailable") {
      return {
        kind: "unavailable",
        reply: summarized.reply,
        reason: summarized.unavailableReason,
      };
    }

    const text = summarized.text.trim();

    if (text.length === 0) {
      return { kind: "unavailable", reply: ASSISTANT_UNAVAILABLE_NOW, reason: "error" };
    }

    return {
      kind: "done",
      compaction: {
        coversMessageId: plan.coversMessageId,
        coversPosition: plan.coversPosition,
        text,
      },
    };
  }
}
