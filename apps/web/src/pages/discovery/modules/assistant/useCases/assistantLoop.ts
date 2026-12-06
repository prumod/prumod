import type {
  AssistantRuntime,
  AssistantUnavailableReason,
} from "../infra/outgoing/assistantRuntime/assistant.runtime.js";
import type { AssistantModelMessage, RecordedStep } from "../domain/conversation.js";
import type { LoadedConversationReadModel } from "../domain/loadedConversation.readModel.js";
import type { ActionsExhaustedBy, GuardedTools } from "./guardedTools.js";
import { ModelInput, type CompactionSummary, type ModelTurnInput } from "./modelInput.js";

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
      readonly outcome: "completed" | "unavailable";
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

const SUMMARY_UNAVAILABLE_REPLY = "O assistente não está disponível agora.";

/** The reply when the final step wrote no text, by the limit that ended the tool calls. */
const LIMIT_REPLY: Readonly<Record<ActionsExhaustedBy, string>> = {
  actionLimit: "Atingi o limite de 10 ações neste pedido. Veja os passos executados acima.",
  subrequestLimit:
    "Atingi o limite de pedidos externos neste pedido. Veja os passos executados acima.",
};

/**
 * Private coordinator of one assistant request (design «Assistant loop», A18):
 * builds the model input, enforces the per-turn token limit, compacts the older conversation
 * with one tool-less `summarize` call when the input passes the threshold, invokes
 * AssistantRuntime with GuardedTools (which writes the final reply with tool calls off once no action
 * is left), and says which limit ended the run when that reply is empty. The summarising call is
 * not an action: it does not count in the 10.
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
        outcome: "unavailable",
        unavailableReason: result.unavailableReason ?? "error",
        reply: result.reply,
        steps: input.tools.steps(),
        turnInput: built.turnInput,
        modelMessages: result.modelMessages,
        compaction,
      };
    }

    const reply = result.reply.trim();
    const exhaustedBy = input.tools.exhaustedBy();

    return {
      outcome: "completed",
      reply: reply.length === 0 && exhaustedBy !== null ? LIMIT_REPLY[exhaustedBy] : reply,
      steps: input.tools.steps(),
      turnInput: built.turnInput,
      modelMessages: result.modelMessages,
      compaction,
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
      return { kind: "unavailable", reply: SUMMARY_UNAVAILABLE_REPLY, reason: "error" };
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
