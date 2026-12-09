// What a `codex exec --json` run says, read from its stdout: one JSON event per line. The runner and
// the judge read the reply, the tools the model called and whether the run failed. Other lines are ignored.
import { z } from "zod";
import { TOOL_SERVER_NAME } from "./codexHarness.js";

/**
 * The allowlisted kinds of a provider error. The runner keeps only the kind: the message that comes with
 * an error is raw provider text, and it stays out of the report and the run.
 */
export const PROVIDER_ERRORS = ["freeUsageLimit", "network", "model", "unknown"] as const;

export type ProviderError = (typeof PROVIDER_ERRORS)[number];

const eventSchema = z
  .object({
    type: z.string(),
    message: z.string().optional(),
    error: z.object({ message: z.string().optional() }).passthrough().optional(),
    item: z
      .object({
        type: z.string(),
        text: z.string().optional(),
        server: z.string().optional(),
        tool: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

type Event = z.infer<typeof eventSchema>;

/** The allowlisted kind of a provider error, from the words of its message. The message is never kept. */
function providerErrorKindOf(message: string): ProviderError {
  if (/usage limit|rate limit|quota|too many requests|\b429\b/i.test(message)) {
    return "freeUsageLimit";
  }

  if (/network|connect|disconnect|stream|timed out|dns|unreachable/i.test(message)) {
    return "network";
  }

  if (/\bmodel\b/i.test(message)) return "model";

  return "unknown";
}

/** The items a model's turn is made of that are not tool calls: its reply, its reasoning and Codex's own notices. */
const NOT_TOOL_ITEMS = ["agent_message", "reasoning", "error"];

/** A completed item as the tool it called: `mcp__<server>__<tool>` for an MCP tool, the item's type for any other. */
function toolNameOf(item: NonNullable<Event["item"]>) {
  return item.type === "mcp_tool_call"
    ? `mcp__${item.server ?? ""}__${item.tool ?? ""}`
    : item.type;
}

/** The assistant's tools carry the server's name: `mcp__prumod__<name>`. */
export const isAssistantTool = (name: string) => name.startsWith(`mcp__${TOOL_SERVER_NAME}__`);

/** The events of a run's stdout: each line that is a JSON object of the shape the runner reads. */
function eventsOfLines(stdout: string): Event[] {
  return stdout
    .split("\n")
    .filter((line) => line.trim().startsWith("{"))
    .flatMap((line) => {
      try {
        const parsed = eventSchema.safeParse(JSON.parse(line));

        return parsed.success ? [parsed.data] : [];
      } catch {
        return [];
      }
    });
}

/**
 * What one run's stdout says: the reply's text, the tools the model called, and whether it failed.
 * A `turn.failed` event is a failure, and its provider kind is kept. An `error` event alone is not:
 * Codex reports a retried connection that way, and the run goes on.
 */
export function eventsOf(stdout: string) {
  const events = eventsOfLines(stdout);

  const items = events.flatMap((event) =>
    event.type === "item.completed" && event.item ? [event.item] : [],
  );

  const failure = events.find((event) => event.type === "turn.failed");

  return {
    text: items
      .filter((item) => item.type === "agent_message")
      .map((item) => item.text ?? "")
      .join("\n")
      .trim(),
    tools: items.filter((item) => !NOT_TOOL_ITEMS.includes(item.type)).map(toolNameOf),
    failed: failure !== undefined,
    providerError:
      failure === undefined
        ? undefined
        : providerErrorKindOf(failure.error?.message ?? failure.message ?? ""),
  };
}

/** The provider error kind of a run's stdout, or null when the run has no failed turn. */
export function providerErrorOf(stdout: string): ProviderError | null {
  return eventsOf(stdout).providerError ?? null;
}
