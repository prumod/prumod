import type { z } from "zod";
import type { ActionInputPayload } from "../../../../../../../shared/actions/actions.js";
import type { AssistantModelMessage, RecordedStep } from "../../../domain/conversation.js";

/** One tool exposed to the model runtime in Prumod's own format (no AI SDK types). */
export type ToolDefinition = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodType;
};

/** Interface that AssistantRuntime uses to inspect definitions and execute guarded tools. */
export interface ToolExecutor {
  definitions(): readonly ToolDefinition[];
  call(
    name: string,
    rawInput: ActionInputPayload,
  ): Promise<{ readonly result: ActionInputPayload; readonly step: RecordedStep }>;
  /**
   * True once a data change waits for the person's answer: the run ends there, and the
   * confirmation continues the request (design «Assistant loop», «Confirmar?»).
   */
  hasPendingConfirmation(): boolean;
  /**
   * Refuses, as a step, a call the runtime rejected before it could run (an unknown tool, or input
   * it could not read). It counts against the same limits as `call`.
   */
  reject(
    name: string,
    rawInput: ActionInputPayload,
  ): { readonly result: ActionInputPayload; readonly step: RecordedStep };
  /** True once a call was refused for a limit: the runtime then asks for the final reply only. */
  limitRefused(): boolean;
}

export type AssistantRunRequest = {
  readonly instructions: string;
  readonly messages: readonly AssistantModelMessage[];
  readonly tools: ToolExecutor;
  readonly maxSteps: number;
  readonly signal?: AbortSignal;
};

export type AssistantUnavailableReason = "dailyLimit" | "spendLimit" | "error";

export type AssistantRunOutput = {
  readonly outcome: "completed" | "awaitingConfirmation" | "unavailable";
  readonly reply: string;
  readonly modelMessages: readonly AssistantModelMessage[];
  readonly unavailableReason?: AssistantUnavailableReason;
};

/** One tool-less model call that summarises older conversation (design «Model input», Compaction). */
export type AssistantSummarizeRequest = {
  readonly instructions: string;
  readonly messages: readonly AssistantModelMessage[];
  readonly signal?: AbortSignal;
};

export type AssistantSummarizeOutput =
  | { readonly outcome: "completed"; readonly text: string }
  | {
      readonly outcome: "unavailable";
      readonly reply: string;
      readonly unavailableReason: AssistantUnavailableReason;
    };

/**
 * Seam for model execution (design «Assistant loop»):
 * AiSdkAssistantRuntime for Workers AI / Anthropic, ScriptedAssistantRuntime for deterministic runs.
 */
export interface AssistantRuntime {
  run(request: AssistantRunRequest): Promise<AssistantRunOutput>;
  /** One call with no tools; it counts in the request's subrequest budget, not in the 10 actions. */
  summarize(request: AssistantSummarizeRequest): Promise<AssistantSummarizeOutput>;
}
