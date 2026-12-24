import type { z } from "zod";
import type { ActionInputPayload } from "../../../../../../../shared/actions/actions.js";
import type { AssistantModelMessage, RecordedStep } from "../../../domain/conversation.js";

export type ToolDefinition = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodType;
};

export interface ToolExecutor {
  definitions(): readonly ToolDefinition[];
  call(
    name: string,
    rawInput: ActionInputPayload,
  ): Promise<{ readonly result: ActionInputPayload; readonly step: RecordedStep }>;
  hasPendingConfirmation(): boolean;
  reject(
    name: string,
    rawInput: ActionInputPayload,
  ): { readonly result: ActionInputPayload; readonly step: RecordedStep };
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

export interface AssistantRuntime {
  run(request: AssistantRunRequest): Promise<AssistantRunOutput>;
  summarize(request: AssistantSummarizeRequest): Promise<AssistantSummarizeOutput>;
}
