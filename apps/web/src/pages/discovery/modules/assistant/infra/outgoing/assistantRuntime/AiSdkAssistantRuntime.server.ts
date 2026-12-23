import {
  APICallError,
  generateText,
  stepCountIs,
  tool,
  wrapLanguageModel,
  type LanguageModel,
  type LanguageModelUsage,
  type ModelMessage,
  type StepResult,
  type SystemModelMessage,
  type ToolSet,
} from "ai";
import { untilAborted } from "@prumod/shared/deadline";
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

/**
 * How long the runtime waits for the model. A run and the compaction before it take at most 150 s
 * together, inside the 3 minutes that a request's claim holds the conversation (requestClaim.ts).
 */
export type ModelTimeouts = {
  /** One model call. */
  readonly callMs: number;
  /** A whole run: every step, the tools between them and the retry. */
  readonly runMs: number;
  /** A whole summary, its retry included. */
  readonly summarizeMs: number;
};

const DEFAULT_TIMEOUTS: ModelTimeouts = { callMs: 60_000, runMs: 120_000, summarizeMs: 30_000 };

/** The wait before the one retry is random between half of this and one and a half times it. */
const RETRY_DELAY_MS = 1_000;

const waitBeforeRetry = () =>
  new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAY_MS * (0.5 + Math.random())));

/** A signal that aborts with `signal`, when there is one, or after `ms`. */
function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);

  return signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
}

type ProviderModel = Exclude<LanguageModel, string>;

/**
 * The model with each call ended after `callMs` or when the caller aborts. The AI SDK's own
 * `timeout` only signals the provider, so a provider that ignores the signal would still hang.
 */
function withCallTimeout(model: ProviderModel, callMs: number): ProviderModel {
  return wrapLanguageModel({
    model,
    middleware: {
      wrapGenerate: ({ model: provider, params }) => {
        const signal = withTimeout(params.abortSignal, callMs);

        return untilAborted(provider.doGenerate({ ...params, abortSignal: signal }), signal);
      },
    },
  });
}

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

/** What a tool call that threw returns; the run stops before the model reads it. */
const TOOL_FAILED_RESULT: ActionInputPayload = { outcome: "failed" };

/** Prumod's answer to a call the AI SDK rejected, should a refusal be missing. */
const REJECTED_CALL_RESULT: ActionInputPayload = {
  outcome: "refused",
  reason: "invalidInput",
  effect: "Os argumentos fornecidos para a ação são inválidos.",
};

/**
 * The error that stops a run whose tool threw: an unexpected failure (such as the database), never
 * shown to the model or the person. Its name is the error class the failure log reports.
 */
function toolCallFailed(toolName: string): Error {
  return Object.assign(new Error(`The tool call ${toolName} failed.`), { name: "ToolCallFailed" });
}

/** Content-free: the tool and the error class, never the message, which may hold internal details. */
function logToolFailure(toolName: string, errorClass: string) {
  console.error(JSON.stringify({ event: "assistant_tool_failed", toolName, errorClass }));
}

/** A JSON object payload, or an empty one for anything else. */
const payloadOrEmpty = jsonPayloadSchema.catch({});

/** The input of a rejected call, which the AI SDK keeps as the model's raw JSON text. */
function parsedInput(text: string): ActionInputPayload {
  try {
    return payloadOrEmpty.parse(JSON.parse(text));
  } catch {
    return {};
  }
}

/** The messages with Prumod's refusal in place of the AI SDK's error text for each rejected call. */
function withRefusals(
  messages: readonly ModelMessage[],
  refusals: ReadonlyMap<string, ActionInputPayload>,
): ModelMessage[] {
  return messages.map((message) => {
    if (message.role !== "tool") return message;

    return {
      ...message,
      content: message.content.map((part) => {
        // Only the AI SDK's error results are replaced: a result that ran keeps its output, even
        // when a provider reuses its tool call id in a later turn.
        if (part.type !== "tool-result") return part;

        if (part.output.type !== "error-text" && part.output.type !== "error-json") return part;

        const refusal = refusals.get(part.toolCallId) ?? REJECTED_CALL_RESULT;

        return { ...part, output: { type: "json" as const, value: refusal } };
      }),
    };
  });
}

/**
 * The run's messages to store: each step's text and tool calls, then one tool message per call,
 * so a later request never sends a tool call without its result.
 */
function storedMessages(
  steps: readonly StepResult<ToolSet>[],
  refusals: ReadonlyMap<string, ActionInputPayload>,
): AssistantModelMessage[] {
  return steps.flatMap((step) => {
    const toolCalls: AssistantToolCall[] = step.toolCalls.map((call) => ({
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      input: payloadOrEmpty.parse(call.input),
    }));

    const reply: AssistantModelMessage[] =
      step.text.length > 0 || toolCalls.length > 0
        ? [
            {
              role: "assistant",
              content: step.text,
              toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
            },
          ]
        : [];

    const results: AssistantModelMessage[] = toolCalls.map((call) => {
      const output = step.toolResults.find(
        (toolResult) => toolResult.toolCallId === call.toolCallId,
      )?.output;

      const parsed = jsonPayloadSchema.safeParse(output);

      return {
        role: "tool",
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        result:
          output === undefined
            ? (refusals.get(call.toolCallId) ?? REJECTED_CALL_RESULT)
            : parsed.success
              ? parsed.data
              : { value: String(output) },
      };
    });

    return [...reply, ...results];
  });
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
  private readonly model: ProviderModel;

  constructor(
    model: ProviderModel,
    private readonly settings: AiSdkModelSettings = {},
    private readonly now: () => Date = () => new Date(),
    private readonly timeouts: ModelTimeouts = DEFAULT_TIMEOUTS,
  ) {
    this.model = withCallTimeout(model, timeouts.callMs);
  }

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
    /** Set when a tool threw: the run stops before the model reads anything about it. */
    let failedTool: string | null = null;
    /** Set when the step about to run is the final reply, with tool calls off. */
    let finalStepTaken = false;
    /** Prumod's refusal of each call the AI SDK rejected, by tool call id, in place of its error text. */
    const refusals = new Map<string, ActionInputPayload>();

    for (const definition of request.tools.definitions()) {
      aiTools[definition.name] = tool({
        description: definition.description,
        inputSchema: definition.inputSchema,
        execute: async (rawInput) => {
          toolCallsRun += 1;

          try {
            const { result } = await request.tools.call(
              definition.name,
              payloadOrEmpty.parse(rawInput),
            );

            return result;
          } catch (error) {
            failedTool = definition.name;
            logToolFailure(definition.name, error instanceof Error ? error.name : "unknown");

            return TOOL_FAILED_RESULT;
          }
        },
      });
    }

    const mappedMessages = this.messages(request.messages);
    const signal = withTimeout(request.signal, this.timeouts.runMs);

    const stopIfToolFailed = () => {
      if (failedTool !== null) throw toolCallFailed(failedTool);
    };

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
          // Once a limit refused a call, one more step writes the reply with the same tools
          // declared (the history holds tool calls, and the cached prefix stays the same) and
          // none allowed.
          prepareStep: ({ messages }) => {
            stopIfToolFailed();

            finalStepTaken = request.tools.limitRefused();

            const prepared = withRefusals(messages, refusals);

            return finalStepTaken
              ? { messages: prepared, toolChoice: "none" as const }
              : { messages: prepared };
          },
          // A data change that waits for the person ends the run: the confirmation continues it.
          stopWhen: [
            stepCountIs(request.maxSteps),
            () => finalStepTaken,
            () => request.tools.hasPendingConfirmation(),
          ],
          // A call the AI SDK rejects (unknown tool, unreadable input) is refused by GuardedTools,
          // which counts it, before any call of the step runs.
          repairToolCall: async ({ toolCall }) => {
            toolCallsRun += 1;

            const { result } = request.tools.reject(toolCall.toolName, parsedInput(toolCall.input));

            refusals.set(toolCall.toolCallId, result);

            return null;
          },
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          // The one retry is withOneRetry's: it restarts only while no tool has run.
          maxRetries: 0,
          providerOptions: this.settings.callOptions,
          abortSignal: signal,
          onStepEnd: (step) => logModelCall("run", step.usage),
        });

        stopIfToolFailed();

        return { reply: result.text.trim(), modelMessages: storedMessages(result.steps, refusals) };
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

    return {
      outcome: request.tools.hasPendingConfirmation() ? "awaitingConfirmation" : "completed",
      ...attempted.value,
    };
  }

  /** One call with no tools: the model gets the instructions and the messages and writes text. */
  async summarize(request: AssistantSummarizeRequest): Promise<AssistantSummarizeOutput> {
    const mappedMessages = toModelMessages(request.messages);
    const signal = withTimeout(request.signal, this.timeouts.summarizeMs);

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
          abortSignal: signal,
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
   * Runs one model call; a transient provider error gets one retry, after a short wait, while
   * `canRestart` holds; any other error, a timeout included, is classified. `signal` is the
   * caller's own: its abort is thrown on.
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

        if (classified.retryable && attempt < maxAttempts && canRestart()) {
          await waitBeforeRetry();
          continue;
        }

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
