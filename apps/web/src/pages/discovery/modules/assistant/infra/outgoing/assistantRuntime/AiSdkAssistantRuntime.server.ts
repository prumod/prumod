import {
  APICallError,
  generateText,
  stepCountIs,
  tool,
  type LanguageModel,
  type LanguageModelUsage,
  type ModelMessage,
  type SystemModelMessage,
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
} from "./assistant.runtime.js";
import {
  classifyProviderError,
  unavailableReply,
  type ClassifiedProviderError,
} from "./providerUnavailability.js";
import type { AssistantModelMessage, AssistantToolCall } from "../../../domain/conversation.js";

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

type Attempted<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly classified: ClassifiedProviderError };

type ProviderOptions = NonNullable<SystemModelMessage["providerOptions"]>;

/** Provider settings the composition chooses with the model (design «Model input», Configuration). */
export type AiSdkModelSettings = {
  /** Options for every call, such as the model's effort. */
  readonly callOptions?: ProviderOptions;
  /**
   * Options that end a cached prefix. The runtime puts them on the instructions (with the tools
   * before them) and on the last message of the request (the history and the current turn).
   */
  readonly cacheBreakpoint?: ProviderOptions;
};

/** One `assistant_model_call` log line per model call: token counts only, never content. */
function logModelCall(call: "run" | "summarize", usage: LanguageModelUsage) {
  console.log(
    JSON.stringify({
      event: "assistant_model_call",
      call,
      inputTokens: usage.inputTokens ?? null,
      cachedInputTokens: usage.inputTokenDetails.cacheReadTokens ?? null,
      cacheWriteTokens: usage.inputTokenDetails.cacheWriteTokens ?? null,
      outputTokens: usage.outputTokens ?? null,
    }),
  );
}

/**
 * Vercel AI SDK implementation of AssistantRuntime (design «Assistant loop»):
 * converts Prumod tool definitions into AI SDK tools backed by GuardedTools, maps Prumod messages
 * to and from ModelMessage, and handles one transient retry (only before any tool has run) and
 * provider error classification. `run` and `summarize` call the one model the composition chose,
 * with its settings, and log each model call's tokens.
 */
export class AiSdkAssistantRuntime implements AssistantRuntime {
  constructor(
    private readonly model: LanguageModel,
    private readonly settings: AiSdkModelSettings = {},
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The instructions as a system message that ends the cached prefix of tools and instructions. */
  private instructions(text: string): SystemModelMessage {
    return { role: "system", content: text, providerOptions: this.settings.cacheBreakpoint };
  }

  /** The messages, the last one ending the cached prefix of the history and the current turn. */
  private messages(messages: readonly AssistantModelMessage[]): ModelMessage[] {
    const mapped = toModelMessages(messages);
    const last = mapped.at(-1);

    if (last === undefined || this.settings.cacheBreakpoint === undefined) return mapped;

    return [...mapped.slice(0, -1), { ...last, providerOptions: this.settings.cacheBreakpoint }];
  }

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

    const mappedMessages = this.messages(request.messages);

    // A restart replays the whole multi-step call on the same tools: only while no tool has run,
    // so a mid-loop error never doubles the steps or the subrequests.
    const attempted = await this.withOneRetry(
      request.signal,
      () => toolCallsRun === 0,
      async () => {
        const result = await generateText({
          model: this.model,
          instructions: this.instructions(request.instructions),
          messages: mappedMessages,
          tools: aiTools,
          stopWhen: stepCountIs(request.maxSteps),
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          // The one retry is withOneRetry's: it restarts only while no tool has run.
          maxRetries: 0,
          providerOptions: this.settings.callOptions,
          abortSignal: request.signal,
          onStepEnd: (step) => logModelCall("run", step.usage),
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
        reply: unavailableReply(attempted.classified.reason, this.now()),
        modelMessages: [],
        unavailableReason: attempted.classified.reason,
      };
    }

    return { outcome: "completed", ...attempted.value };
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
          instructions: request.instructions,
          messages: mappedMessages,
          maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
          maxRetries: 0,
          providerOptions: this.settings.callOptions,
          abortSignal: request.signal,
          onStepEnd: (step) => logModelCall("summarize", step.usage),
        });

        return result.text.trim();
      },
    );

    if (!attempted.ok) {
      return {
        outcome: "unavailable",
        reply: unavailableReply(attempted.classified.reason, this.now()),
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
        const classified = classifyProviderError(err);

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

    return { ok: false, classified: { retryable: false, reason: "error" } };
  }
}
