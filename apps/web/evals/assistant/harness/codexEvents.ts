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
        id: z.string().optional(),
        type: z.string(),
        text: z.string().optional(),
        message: z.string().optional(),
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

/** A started or completed item as the tool it called: `mcp__<server>__<tool>` for an MCP tool, the item's type for any other. */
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
 * The provider kind of a run's failure: `model` for a reroute, whatever else the turn says (a reroute is
 * why the turn failed, and a "network unreachable" that follows must not hide it), else the failed turn's, else none.
 */
function failureKindOf(failure: Event | undefined, rerouted: boolean): ProviderError | undefined {
  if (rerouted) return "model";

  if (failure !== undefined) {
    return providerErrorKindOf(failure.error?.message ?? failure.message ?? "");
  }

  return undefined;
}

/** Codex reports a model reroute as a completed `error` item whose message starts with this. */
const REROUTE_MESSAGE = /^model rerouted:/i;

/**
 * What one run's stdout says: the reply's text (the turn's last `agent_message`, as Codex's own final
 * output is, not the progress messages before it), the tools the model called, and whether it failed.
 * A `turn.failed` event is a failure, and its provider kind is kept. A reroute is a failure too, of kind
 * `model`: the reply came from another model than the one the report names. An `error` event alone is
 * not: Codex reports a retried connection that way, and the run goes on.
 */
export function eventsOf(stdout: string) {
  const events = eventsOfLines(stdout);

  const items = events.flatMap((event) =>
    event.type === "item.completed" && event.item ? [event.item] : [],
  );

  // A tool item is reported when it starts and again when it completes, with the same id: it counts once.
  // A start with no completion (a run that ended or was killed in the call) still counts.
  const toolItems = events
    .flatMap((event) =>
      (event.type === "item.started" || event.type === "item.completed") && event.item
        ? [event.item]
        : [],
    )
    .filter((item) => !NOT_TOOL_ITEMS.includes(item.type))
    .filter(
      (item, index, all) =>
        item.id === undefined || all.findIndex((other) => other.id === item.id) === index,
    );

  const failure = events.find((event) => event.type === "turn.failed");

  const rerouted = items.some(
    (item) => item.type === "error" && REROUTE_MESSAGE.test(item.message ?? ""),
  );

  const replies = items.filter((item) => item.type === "agent_message");

  return {
    text: (replies[replies.length - 1]?.text ?? "").trim(),
    tools: toolItems.map(toolNameOf),
    failed: failure !== undefined || rerouted,
    rerouted,
    providerError: failureKindOf(failure, rerouted),
  };
}

/** The provider error kind of a run's stdout, or null when the run has no failed turn. */
export function providerErrorOf(stdout: string): ProviderError | null {
  return eventsOf(stdout).providerError ?? null;
}
