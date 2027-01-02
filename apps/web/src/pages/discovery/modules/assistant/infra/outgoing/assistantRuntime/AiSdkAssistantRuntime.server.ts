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
import { describeError, Log } from "@prumod/shared/log";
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

export const MAX_OUTPUT_TOKENS = 4_096;

export const SUMMARY_MAX_OUTPUT_TOKENS = 1_024;

export type ModelTimeouts = {
  readonly callMs: number;
  readonly runMs: number;
  readonly summarizeMs: number;
};

const DEFAULT_TIMEOUTS: ModelTimeouts = { callMs: 60_000, runMs: 120_000, summarizeMs: 30_000 };

const RETRY_DELAY_MS = 1_000;

const waitBeforeRetry = (signal: AbortSignal) => {
  let timer: ReturnType<typeof setTimeout>;
  const clear = () => clearTimeout(timer);

  const waiting = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, RETRY_DELAY_MS * (0.5 + Math.random()));
    signal.addEventListener("abort", clear, { once: true });
  });

  return waiting.finally(() => signal.removeEventListener("abort", clear));
};

function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);

  return signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
}

type ProviderModel = Exclude<LanguageModel, string>;

function withCallTimeout(model: ProviderModel, callMs: number): ProviderModel {
  return wrapLanguageModel({
    model,
    middleware: {
      wrapGenerate: ({ model: provider, params }) => {
        const signal = withTimeout(params.abortSignal, callMs);

        signal.throwIfAborted();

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

const TOOL_FAILED_RESULT: ActionInputPayload = { outcome: "failed" };

const REJECTED_CALL_RESULT: ActionInputPayload = {
  outcome: "refused",
  reason: "invalidInput",
  effect: "Os argumentos fornecidos para a ação são inválidos.",
};

class ToolCallFailed extends Error {
  constructor(toolName: string) {
    super(`The tool call ${toolName} failed.`);
  }
}

const payloadOrEmpty = jsonPayloadSchema.catch({});

function parsedInput(text: string): ActionInputPayload {
  try {
    return payloadOrEmpty.parse(JSON.parse(text));
  } catch {
    return {};
  }
}

function withRefusals(
  messages: readonly ModelMessage[],
  refusals: ReadonlyMap<string, ActionInputPayload>,
): ModelMessage[] {
  return messages.map((message) => {
    if (message.role !== "tool") return message;

    return {
      ...message,
      content: message.content.map((part) => {
        if (part.type !== "tool-result") return part;

        if (part.output.type !== "error-text" && part.output.type !== "error-json") return part;

        const refusal = refusals.get(part.toolCallId) ?? REJECTED_CALL_RESULT;

        return { ...part, output: { type: "json" as const, value: refusal } };
      }),
    };
  });
}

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

function stripCacheBreakpoint(message: ModelMessage, breakpoint: ProviderOptions): ModelMessage {
  if (message.providerOptions === undefined) return message;

  const remainingEntries = Object.entries(message.providerOptions).flatMap(
    ([provider, options]) => {
      const breakpointOptions = breakpoint[provider];

      if (breakpointOptions === undefined) return [[provider, options] as const];

      const keptEntries = Object.entries(options).filter(([key]) => !(key in breakpointOptions));

      return keptEntries.length > 0 ? [[provider, Object.fromEntries(keptEntries)] as const] : [];
    },
  );

  if (remainingEntries.length === 0) {
    const { providerOptions: _, ...rest } = message;

    return rest;
  }

  return { ...message, providerOptions: Object.fromEntries(remainingEntries) };
}

function applyCacheBreakpoint(message: ModelMessage, breakpoint: ProviderOptions): ModelMessage {
  const existing = message.providerOptions ?? {};

  const mergedEntries = Object.entries(breakpoint).map(
    ([provider, breakpointOptions]) =>
      [provider, { ...existing[provider], ...breakpointOptions }] as const,
  );

  return {
    ...message,
    providerOptions: { ...existing, ...Object.fromEntries(mergedEntries) },
  };
}

function withCacheBreakpoint(
  messages: readonly ModelMessage[],
  breakpoint: ProviderOptions | undefined,
): ModelMessage[] {
  if (breakpoint === undefined || messages.length === 0) return [...messages];

  const lastIndex = messages.length - 1;

  return messages.map((message, index) =>
    index === lastIndex
      ? applyCacheBreakpoint(message, breakpoint)
      : stripCacheBreakpoint(message, breakpoint),
  );
}

type Attempted<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly classified: ClassifiedProviderError };

type ProviderOptions = NonNullable<SystemModelMessage["providerOptions"]>;

export type AiSdkModelSettings = {
  readonly callOptions?: ProviderOptions;
  readonly cacheBreakpoint?: ProviderOptions;
};

export class AiSdkAssistantRuntime implements AssistantRuntime {
  private readonly model: ProviderModel;

  constructor(
    model: ProviderModel,
    private readonly settings: AiSdkModelSettings = {},
    private readonly now: () => Date = () => new Date(),
    private readonly log = new Log(),
    private readonly timeouts: ModelTimeouts = DEFAULT_TIMEOUTS,
  ) {
    this.model = withCallTimeout(model, timeouts.callMs);
  }

  private logModelCall(call: "run" | "summarize", usage: LanguageModelUsage) {
    this.log.info("assistant_model_call", {
      call,
      inputTokens: usage.inputTokens ?? null,
      cachedInputTokens: usage.inputTokenDetails.cacheReadTokens ?? null,
      cacheWriteTokens: usage.inputTokenDetails.cacheWriteTokens ?? null,
      outputTokens: usage.outputTokens ?? null,
    });
  }

  private instructions(text: string): SystemModelMessage {
    return { role: "system", content: text, providerOptions: this.settings.cacheBreakpoint };
  }

  async run(request: AssistantRunRequest): Promise<AssistantRunOutput> {
    const aiTools: ToolSet = {};
    let toolCallsRun = 0;
    let failedTool: string | null = null;
    let finalStepTaken = false;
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
            this.log.error("assistant_tool_failed", {
              toolName: definition.name,
              ...describeError(error),
            });

            return TOOL_FAILED_RESULT;
          }
        },
      });
    }

    const mappedMessages = toModelMessages(request.messages);
    const signal = withTimeout(request.signal, this.timeouts.runMs);

    const stopIfToolFailed = () => {
      if (failedTool !== null) throw new ToolCallFailed(failedTool);
    };

    const attempted = await this.withOneRetry(
      request.signal,
      signal,
      () => toolCallsRun === 0,
      async () => {
        const result = await generateText({
          model: this.model,
          instructions: this.instructions(request.instructions),
          messages: mappedMessages,
          tools: aiTools,
          prepareStep: ({ messages }) => {
            stopIfToolFailed();

            finalStepTaken = request.tools.limitRefused();

            const prepared = withCacheBreakpoint(
              withRefusals(messages, refusals),
              this.settings.cacheBreakpoint,
            );

            return finalStepTaken
              ? { messages: prepared, toolChoice: "none" as const }
              : { messages: prepared };
          },
          stopWhen: [
            stepCountIs(request.maxSteps),
            () => finalStepTaken,
            () => request.tools.hasPendingConfirmation(),
          ],
          repairToolCall: async ({ toolCall }) => {
            toolCallsRun += 1;

            const { result } = request.tools.reject(toolCall.toolName, parsedInput(toolCall.input));

            refusals.set(toolCall.toolCallId, result);

            return null;
          },
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          maxRetries: 0,
          providerOptions: this.settings.callOptions,
          abortSignal: signal,
          onStepEnd: (step) => this.logModelCall("run", step.usage),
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

  async summarize(request: AssistantSummarizeRequest): Promise<AssistantSummarizeOutput> {
    const mappedMessages = toModelMessages(request.messages);
    const signal = withTimeout(request.signal, this.timeouts.summarizeMs);

    const attempted = await this.withOneRetry(
      request.signal,
      signal,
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
          onStepEnd: (step) => this.logModelCall("summarize", step.usage),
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

  private async withOneRetry<T>(
    caller: AbortSignal | undefined,
    deadline: AbortSignal,
    canRestart: () => boolean,
    call: () => Promise<T>,
  ): Promise<Attempted<T>> {
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (attempt > 1) await untilAborted(waitBeforeRetry(deadline), deadline);
        deadline.throwIfAborted();

        return { ok: true, value: await untilAborted(call(), deadline) };
      } catch (error) {
        if (caller?.aborted) throw error;

        const err = error instanceof Error ? error : new Error(String(error));
        const classified = classifyProviderError(err);

        if (!deadline.aborted && classified.retryable && attempt < maxAttempts && canRestart())
          continue;

        if (!(err instanceof ToolCallFailed))
          this.log.error("assistant_provider_failed", {
            statusCode: APICallError.isInstance(err) ? err.statusCode : undefined,
            ...describeError(err),
            reason: classified.reason,
            attempt,
          });

        return { ok: false, classified };
      }
    }

    return { ok: false, classified: { retryable: false, reason: "error" } };
  }
}
