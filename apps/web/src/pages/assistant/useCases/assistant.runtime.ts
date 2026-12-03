import type { z } from "zod";
import type { ActionInputPayload } from "../../../shared/actions/actions.js";
import type { AssistantModelMessage, RecordedStep } from "./conversation.types.js";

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
}

export type AssistantRunRequest = {
  readonly instructions: string;
  readonly messages: readonly AssistantModelMessage[];
  readonly tools: ToolExecutor;
  readonly maxSteps: number;
  readonly signal?: AbortSignal;
};

export type AssistantUnavailableReason = "dailyLimit" | "spendLimit" | "error";

export type AssistantRunResult = {
  readonly outcome: "completed" | "unavailable";
  readonly reply: string;
  readonly modelMessages: readonly AssistantModelMessage[];
  readonly unavailableReason?: AssistantUnavailableReason;
};

export type AssistantSummarizeRequest = {
  readonly messages: readonly AssistantModelMessage[];
  readonly signal?: AbortSignal;
};

/**
 * Seam for model execution (design «Assistant loop»):
 * AiSdkAssistantRuntime for Workers AI / Anthropic, ScriptedAssistantRuntime for deterministic runs.
 */
export interface AssistantRuntime {
  run(request: AssistantRunRequest): Promise<AssistantRunResult>;
  summarize(request: AssistantSummarizeRequest): Promise<string>;
}
