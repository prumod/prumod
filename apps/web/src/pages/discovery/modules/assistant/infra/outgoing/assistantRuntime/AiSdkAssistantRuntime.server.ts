import {
  APICallError,
  generateText,
  stepCountIs,
  tool,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from "ai";
import { z } from "zod";
import type { ActionInputPayload } from "../../../../../../../shared/actions/actions.js";
import type {
  AssistantRunRequest,
  AssistantRunOutput,
  AssistantRuntime,
  AssistantSummarizeRequest,
  AssistantSummarizeOutput,
  AssistantUnavailableReason,
} from "./assistant.runtime.js";
import type { AssistantModelMessage, AssistantToolCall } from "../../../domain/conversation.js";

const MONTHS_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** Output cap per model call: a concise reply or a few tool calls, with room for reasoning tokens. */
const MAX_OUTPUT_TOKENS = 4_096;

/** The summary is at most 300 words (about 600 tokens in Portuguese): this leaves room and no more. */
const SUMMARY_MAX_OUTPUT_TOKENS = 1_024;

const jsonValueSchema: z.ZodType<ActionInputPayload[string]> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const jsonPayloadSchema: z.ZodType<ActionInputPayload> = z.record(z.string(), jsonValueSchema);

function nextMonthName(now: Date): string {
  const nextIndex = (now.getUTCMonth() + 1) % 12;

  return MONTHS_PT[nextIndex] ?? "janeiro";
}

function toModelMessages(messages: readonly AssistantModelMessage[]): ModelMessage[] {
  const mapped: ModelMessage[] = [];

  for (const message of messages) {
    if (message.role === "user") {
      mapped.push({ role: "user", content: message.content });
      continue;
    }

    if (message.role === "assistant") {
      if (message.toolCalls && message.toolCalls.length > 0) {
        const parts: Array<
          | { readonly type: "text"; readonly text: string }
          | {
              readonly type: "tool-call";
              readonly toolCallId: string;
              readonly toolName: string;
              readonly input: ActionInputPayload;
            }
        > = [];

        if (message.content.length > 0) {
          parts.push({ type: "text", text: message.content });
        }

        for (const call of message.toolCalls) {
          parts.push({
            type: "tool-call",
            toolCallId: call.toolCallId,
            toolName: call.toolName,
            input: call.input,
          });
        }

        mapped.push({ role: "assistant", content: parts });
      } else {
        mapped.push({ role: "assistant", content: message.content });
      }

      continue;
    }

    mapped.push({
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: message.toolCallId,
          toolName: message.toolName,
          output: { type: "json", value: message.result },
        },
      ],
    });
  }

  return mapped;
}

type ClassifiedProviderError = {
  readonly retryable: boolean;
  readonly reason: AssistantUnavailableReason;
  readonly reply: string;
};

function classifyProviderError(error: Error, now: Date): ClassifiedProviderError {
  const statusCode = APICallError.isInstance(error) ? error.statusCode : undefined;
  const body = APICallError.isInstance(error) ? (error.responseBody ?? "") : "";
  const combined = `${error.message} ${body}`.toLowerCase();

  if (combined.includes("3036") || (combined.includes("daily") && combined.includes("neuron"))) {
    return {
      retryable: false,
      reason: "dailyLimit",
      reply: "O assistente não está disponível até amanhã. O resto da página continua a funcionar.",
    };
  }

  if (
    combined.includes("credit balance is too low") ||
    combined.includes("spend limit") ||
    combined.includes("usage limit")
  ) {
    return {
      retryable: false,
      reason: "spendLimit",
      reply: `O assistente não está disponível até 1 de ${nextMonthName(now)}. O resto da página continua a funcionar.`,
    };
  }

  const retryable =
    statusCode === 429 ||
    statusCode === 529 ||
    (statusCode !== undefined && statusCode >= 500) ||
    combined.includes("3040") ||
    combined.includes("timeout") ||
    combined.includes("overloaded") ||
    combined.includes("econnrefused") ||
    combined.includes("fetch failed");

  return {
    retryable,
    reason: "error",
    reply: "O assistente não está disponível agora.",
  };
}

type Attempted<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly classified: ClassifiedProviderError };

const GENERIC_UNAVAILABLE: ClassifiedProviderError = {
  retryable: false,
  reason: "error",
  reply: "O assistente não está disponível agora.",
};

/**
 * Vercel AI SDK implementation of AssistantRuntime (design «Assistant loop»):
 * converts Prumod tool definitions into AI SDK tools backed by GuardedTools, maps Prumod messages
 * to and from ModelMessage, and handles one transient retry (only before any tool has run) and
 * provider error classification. `run` and `summarize` call the one model the composition chose.
 */
export class AiSdkAssistantRuntime implements AssistantRuntime {
  constructor(
    private readonly model: LanguageModel,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async run(request: AssistantRunRequest): Promise<AssistantRunOutput> {
    const aiTools: ToolSet = {};
    /** Tool calls that reached GuardedTools: from the first one on, a restart would run them again. */
    let toolCallsRun = 0;

    for (const definition of request.tools.definitions()) {
      aiTools[definition.name] = tool({
        description: definition.description,
        inputSchema: definition.inputSchema,
        execute: async (rawInput) => {
          const parsed = jsonPayloadSchema.safeParse(rawInput);
          const payload: ActionInputPayload = parsed.success ? parsed.data : {};
          toolCallsRun += 1;

          const { result } = await request.tools.call(definition.name, payload);

          return result;
        },
      });
    }

    const mappedMessages = toModelMessages(request.messages);

    // A restart replays the whole multi-step call on the same tools: only while no tool has run,
    // so a mid-loop error never doubles the steps or the subrequests.
    const attempted = await this.withOneRetry(
      request.signal,
      () => toolCallsRun === 0,
      async () => {
        const result = await generateText({
          model: this.model,
          system: request.instructions,
          messages: mappedMessages,
          tools: aiTools,
          // A data change that waits for the person ends the run: the confirmation continues it.
          stopWhen: [stepCountIs(request.maxSteps), () => request.tools.hasPendingConfirmation()],
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          maxRetries: 0,
          abortSignal: request.signal,
        });

        const modelMessages: AssistantModelMessage[] = [];

        for (const step of result.steps) {
          const toolCalls: AssistantToolCall[] = step.toolCalls.map((call) => {
            const parsed = jsonPayloadSchema.safeParse(call.input);

            return {
              toolCallId: call.toolCallId,
              toolName: call.toolName,
              input: parsed.success ? parsed.data : {},
            };
          });

          if (step.text.length > 0 || toolCalls.length > 0) {
            modelMessages.push({
              role: "assistant",
              content: step.text,
              toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
            });
          }

          for (const toolResult of step.toolResults) {
            const parsed = jsonPayloadSchema.safeParse(toolResult.output);

            modelMessages.push({
              role: "tool",
              toolCallId: toolResult.toolCallId,
              toolName: toolResult.toolName,
              result: parsed.success ? parsed.data : { value: String(toolResult.output) },
            });
          }
        }

        return { reply: result.text.trim(), modelMessages };
      },
    );

    if (!attempted.ok) {
      return {
        outcome: "unavailable",
        reply: attempted.classified.reply,
        modelMessages: [],
        unavailableReason: attempted.classified.reason,
      };
    }

    return {
      outcome: request.tools.hasPendingConfirmation() ? "awaitingConfirmation" : "completed",
      ...attempted.value,
    };
  }

  /** One call with no tools: the model gets the instructions and the messages and writes text. */
  async summarize(request: AssistantSummarizeRequest): Promise<AssistantSummarizeOutput> {
    const mappedMessages = toModelMessages(request.messages);

    const attempted = await this.withOneRetry(
      request.signal,
      () => true,
      async () => {
        const result = await generateText({
          model: this.model,
          system: request.instructions,
          messages: mappedMessages,
          maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
          maxRetries: 0,
          abortSignal: request.signal,
        });

        return result.text.trim();
      },
    );

    if (!attempted.ok) {
      return {
        outcome: "unavailable",
        reply: attempted.classified.reply,
        unavailableReason: attempted.classified.reason,
      };
    }

    return { outcome: "completed", text: attempted.value };
  }

  /**
   * Runs one model call; a transient provider error gets one retry while `canRestart` holds, any
   * other error is classified.
   */
  private async withOneRetry<T>(
    signal: AbortSignal | undefined,
    canRestart: () => boolean,
    call: () => Promise<T>,
  ): Promise<Attempted<T>> {
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return { ok: true, value: await call() };
      } catch (error) {
        if (signal?.aborted) throw error;

        const err = error instanceof Error ? error : new Error(String(error));
        const classified = classifyProviderError(err, this.now());

        if (classified.retryable && attempt < maxAttempts && canRestart()) continue;

        // Content-free: the status, the error class and the reason, never the prompt or the reply.
        console.error(
          JSON.stringify({
            event: "assistant_provider_failed",
            statusCode: APICallError.isInstance(err) ? err.statusCode : undefined,
            errorClass: err.name,
            reason: classified.reason,
            attempt,
          }),
        );

        return { ok: false, classified };
      }
    }

    return { ok: false, classified: GENERIC_UNAVAILABLE };
  }
}
