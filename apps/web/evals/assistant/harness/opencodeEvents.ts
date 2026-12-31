import { z } from "zod";
import { TOOL_SERVER_NAME } from "./opencodeHarness.js";

export const PROVIDER_ERRORS = ["freeUsageLimit", "network", "model", "unknown"] as const;

export type ProviderError = (typeof PROVIDER_ERRORS)[number];

const eventSchema = z
  .object({
    type: z.string(),
    part: z
      .object({
        type: z.string().optional(),
        text: z.string().optional(),
        tool: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const errorDetailSchema = z.object({ type: z.string() }).passthrough();

function providerErrorKindOf(type: string): ProviderError {
  if (type === "provider.free-limit") return "freeUsageLimit";

  if (type.includes("network")) return "network";

  if (type.includes("model")) return "model";

  return "unknown";
}

function errorTypeOf(event: z.infer<typeof eventSchema>) {
  const detail = errorDetailSchema.safeParse(event.error);

  return detail.success ? detail.data.type : "";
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

export function eventsOf(stdout: string) {
  const events = parsedEventsOf(stdout);
  const error = events.find((event) => event.type === "error");

  return {
    text: events
      .filter((event) => event.type === "text")
      .map((event) => event.part?.text ?? "")
      .join("\n")
      .trim(),
    tools: events
      .filter(
        (event) =>
          event.type === "tool_use" ||
          event.type === "tool" ||
          event.part?.type === "tool" ||
          event.part?.type === "tool_use",
      )
      .map((event) => event.part?.tool ?? ""),
    failed: error !== undefined,
    providerError: error === undefined ? undefined : providerErrorKindOf(errorTypeOf(error)),
  };
}

export const isAssistantTool = (name: string) => name.startsWith(`${TOOL_SERVER_NAME}_`);

export function providerErrorOf(stdout: string): ProviderError | null {
  return eventsOf(stdout).providerError ?? null;
}
