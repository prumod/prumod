import { z } from "zod";
import { ASSISTANT_TOOL_PREFIX } from "./claudeHarness.js";

export const PROVIDER_ERRORS = ["usageLimit", "network", "model", "unknown"] as const;

export type ProviderError = (typeof PROVIDER_ERRORS)[number];

const blockSchema = z
  .object({ type: z.string(), text: z.string().optional(), name: z.string().optional() })
  .passthrough();

const eventSchema = z
  .object({
    type: z.string(),
    subtype: z.string().optional(),
    tools: z.array(z.string()).optional(),
    is_error: z.boolean().optional(),
    api_error_status: z.number().nullable().optional(),
    is_api_error_message: z.boolean().optional(),
    message: z
      .object({ model: z.string().optional(), content: z.unknown().optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

type Event = z.infer<typeof eventSchema>;

function providerErrorKindOf(result: Event): ProviderError {
  if (result.api_error_status === 429) return "usageLimit";

  if (result.api_error_status === 404) return "model";

  if (result.api_error_status === null) return "network";

  return "unknown";
}

function parsedEventsOf(stdout: string) {
  return stdout.split("\n").flatMap((line) => {
    if (!line.trim().startsWith("{")) return [];

    try {
      const parsed = eventSchema.safeParse(JSON.parse(line));

      return parsed.success ? [parsed.data] : [];
    } catch {
      return [];
    }
  });
}

function blocksOf(event: Event) {
  const parsed = z.array(blockSchema).safeParse(event.message?.content);

  return parsed.success ? parsed.data : [];
}

export function eventsOf(stdout: string, expectedModel: string) {
  const events = parsedEventsOf(stdout);
  const result = events.find((event) => event.type === "result");

  const turns = events.filter(
    (event) => event.type === "assistant" && event.is_api_error_message !== true,
  );

  const blocks = turns.flatMap(blocksOf);

  const otherModel = turns.some(
    (event) => event.message?.model !== undefined && event.message.model !== expectedModel,
  );

  const providerError: ProviderError | undefined =
    result?.is_error === true ? providerErrorKindOf(result) : otherModel ? "model" : undefined;

  return {
    text: blocks
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("\n")
      .trim(),
    tools: blocks.filter((block) => block.type === "tool_use").map((block) => block.name ?? ""),
    offeredTools: events.flatMap((event) =>
      event.type === "system" && event.subtype === "init" ? (event.tools ?? []) : [],
    ),
    finished: result !== undefined,
    failed: providerError !== undefined,
    providerError,
  };
}

export const isAssistantTool = (name: string) => name.startsWith(ASSISTANT_TOOL_PREFIX);

export function providerErrorOf(stdout: string, expectedModel: string): ProviderError | null {
  return eventsOf(stdout, expectedModel).providerError ?? null;
}
