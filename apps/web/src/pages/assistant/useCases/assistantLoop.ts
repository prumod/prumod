import type { ActionInputPayload } from "../../../shared/actions/actions.js";
import type { AssistantRuntime, ToolExecutor } from "./assistant.runtime.js";
import type {
  AssistantModelMessage,
  LoadedConversation,
  RecordedStep,
} from "./conversation.types.js";
import type { GuardedTools } from "./guardedTools.js";
import { ModelInput, type ModelTurnInput } from "./modelInput.js";

export type AssistantLoopInput = {
  readonly conversation: LoadedConversation;
  readonly turn: ModelTurnInput;
  readonly tools: GuardedTools;
  readonly maxActions: number;
  readonly signal?: AbortSignal;
};

export type AssistantLoopResult =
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
    };

const EMPTY_TOOLS: ToolExecutor = {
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
 * builds the model input, enforces the per-turn token limit, invokes AssistantRuntime with
 * GuardedTools, and handles the final tool-less reply if the 10-action cap was hit.
 */
export class AssistantLoop {
  constructor(
    private readonly runtime: AssistantRuntime,
    private readonly modelInput: ModelInput = new ModelInput(),
  ) {}

  async run(input: AssistantLoopInput): Promise<AssistantLoopResult> {
    const built = this.modelInput.build(input.conversation, input.turn);

    if (built.turnTokens > ModelInput.MAX_TURN_TOKENS) {
      return {
        outcome: "tooLarge",
        reply: "O contexto é demasiado grande: retire comentários ou citações.",
        steps: [],
        turnInput: built.turnInput,
        modelMessages: [],
      };
    }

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
        reply: result.reply,
        steps: input.tools.steps(),
        turnInput: built.turnInput,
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
      outcome: "completed",
      reply,
      steps: input.tools.steps(),
      turnInput: built.turnInput,
      modelMessages,
    };
  }
}
