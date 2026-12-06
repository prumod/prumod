import type { ActionInputPayload } from "../../../../../shared/actions/actions.js";
import type {
  AssistantRuntime,
  ToolExecutor,
} from "../infra/outgoing/assistantRuntime/assistant.runtime.js";
import type { AssistantModelMessage, RecordedStep } from "../domain/conversation.js";
import type { LoadedConversationReadModel } from "../domain/loadedConversation.readModel.js";
import type { GuardedTools } from "./guardedTools.js";
import {
  ModelInput,
  type BuiltModelInput,
  type CompactionSummary,
  type ModelTurnInput,
} from "./modelInput.js";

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
    };

/** The summarising call and its one retry, counted for GuardedTools' subrequest budget. */
const SUMMARIZE_SUBREQUESTS = 2;

const SUMMARY_UNAVAILABLE_REPLY = "O assistente não está disponível agora.";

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

const EMPTY_TOOLS: ToolExecutor = {
  hasPendingConfirmation() {
    return false;
  },
  definitions() {
    return [];
  },
  async call(name: string, rawInput: ActionInputPayload) {
    const step: RecordedStep = {
      action: name,
      kind: "read",
      input: rawInput,
      outcome: "refused",
      reason: "actionLimit",
      effect: "Limite de ações atingido.",
    };

    return {
      step,
      result: { outcome: "refused", reason: "actionLimit", effect: step.effect },
    };
  },
};

/**
 * Private coordinator of one assistant request (design «Assistant loop», A18):
 * builds the model input, enforces the per-turn token limit, compacts the older conversation
 * with one tool-less `summarize` call when the input passes the threshold, invokes
 * AssistantRuntime with GuardedTools, and handles the final tool-less reply if the 10-action cap
 * was hit. The summarising call is not an action: it does not count in the 10.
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

  /** The model's run over a built input, then the final tool-less reply if the actions ran out. */
  private async answer(
    built: Pick<BuiltModelInput, "instructions" | "messages">,
    input: Pick<AssistantLoopInput, "tools" | "maxActions" | "signal">,
  ) {
    const result = await this.runtime.run({
      instructions: built.instructions,
      messages: built.messages,
      tools: input.tools,
      // Second net in the framework: maxActions tool calls + 1 refusal + 1 final text step.
      maxSteps: input.maxActions + 2,
      signal: input.signal,
    });

    if (result.outcome === "unavailable") {
      return {
        outcome: "unavailable" as const,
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

    let reply = result.reply.trim();
    const modelMessages = [...result.modelMessages];

    if (reply.length === 0 && input.tools.remainingActions() === 0) {
      const finalCall = await this.runtime.run({
        instructions: built.instructions,
        messages: [...built.messages, ...modelMessages],
        tools: EMPTY_TOOLS,
        maxSteps: 1,
        signal: input.signal,
      });

      if (finalCall.outcome === "completed" && finalCall.reply.trim().length > 0) {
        reply = finalCall.reply.trim();
        modelMessages.push(...finalCall.modelMessages);
      } else {
        reply = "Atingi o limite de 10 ações neste pedido. Veja os passos executados acima.";
      }
    }

    return {
      outcome: "completed" as const,
      reply,
      steps: input.tools.steps(),
      modelMessages,
    };
  }

  /**
   * Summarises the older conversation when the input would pass the threshold. When the call
   * fails or writes no text, the request stops before the model answers it and stores nothing.
   */
  private async compact(
    input: AssistantLoopInput,
  ): Promise<
    | { readonly kind: "done"; readonly compaction?: CompactionSummary }
    | { readonly kind: "unavailable"; readonly reply: string }
  > {
    const plan = this.modelInput.planCompaction(input.conversation, input.turn);

    if (plan === null) return { kind: "done" };

    input.tools.spend(SUMMARIZE_SUBREQUESTS);

    const summarized = await this.runtime.summarize({ ...plan.request, signal: input.signal });

    if (summarized.outcome === "unavailable") {
      return { kind: "unavailable", reply: summarized.reply };
    }

    const text = summarized.text.trim();

    if (text.length === 0) return { kind: "unavailable", reply: SUMMARY_UNAVAILABLE_REPLY };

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
