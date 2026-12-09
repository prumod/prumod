// The evaluation's tool server: one trial's assistant tools, served over MCP on stdio to Codex.
// Each tool call runs through the real guard (GuardedTools) over a fresh copy of the evaluation
// world, and the guard's steps and the results go to a trace file the runner reads after the run.
// Run by Bun: Codex starts it from the harness configuration (harness/codexHarness.ts), with the
// request's id and the trace path in its environment. Its stdout carries the protocol only;
// diagnostics go to stderr.
import { createInterface } from "node:readline";
import { renameSync, writeFileSync } from "node:fs";
import { z } from "zod";
import type { ActionInputPayload } from "../../../src/shared/actions/actions.js";
import type { ContextItem } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import type { WrittenItem } from "../verifier/verify.js";
import { REFERENCE_REQUESTS } from "../requests/referenceRequests.js";
import { createEvaluationWorld, guardFor, startingViewOf } from "../world/evaluationWorld.js";
import { jsonPayloadOf, jsonPayloadSchema } from "./jsonPayload.js";

/** One line of the protocol, as Codex writes it: a request (with an id) or a notification. */
const messageSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  method: z.string().optional(),
  params: jsonPayloadSchema.optional(),
});

type Message = z.infer<typeof messageSchema>;

const requestId = process.env.EVAL_REQUEST_ID ?? "";
const tracePath = process.env.EVAL_TRACE_PATH ?? "";

/** Set only by the learning test: each result is wrapped with this per-run value, so a reply that holds it proves the result reached the model. */
const resultNonce = process.env.EVAL_RESULT_NONCE ?? "";

const request = REFERENCE_REQUESTS.find((candidate) => candidate.id === requestId);

if (request === undefined || tracePath === "") {
  process.stderr.write(`toolServer: unknown request «${requestId}» or no trace path\n`);
  process.exit(2);
}

const world = createEvaluationWorld();
const start = await startingViewOf(world, request.search ?? {});
const guard = guardFor(world, start, request.mode);

/** The results the model received, in order: the evidence the fact rule checks its reply against. */
const toolResults: string[] = [];

/** The lotes a comment names, or the lote a citation cites: none when a citation is not of a lote. */
function loteIdsOf(item: ContextItem): string[] {
  const { content } = item;

  if (content.kind === "comment") {
    return content.targets.kind === "lotes" ? [...content.targets.ids] : [];
  }

  return content.citation.source.loteId === null ? [] : [content.citation.source.loteId];
}

/** A context item the assistant wrote, as the trace keeps it: its kind, author, lotes and whether it is unsent. */
function writtenOf(item: ContextItem): WrittenItem {
  return {
    kind: item.kind,
    author: item.author,
    loteIds: loteIdsOf(item),
    text: item.text,
    unsent: item.isUnsent,
  };
}

/** The guard's steps, the view after them, the items written and the results: written after every call, so a timeout keeps the trace. */
function writeTrace() {
  const trace = {
    steps: guard.steps(),
    finalSearch: (guard.view() ?? start.view).search,
    written: world.written.items().map(writtenOf),
    toolResults,
  };

  const temporary = `${tracePath}.tmp`;

  writeFileSync(temporary, JSON.stringify(trace));
  renameSync(temporary, tracePath);
}

function send(message: ActionInputPayload) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
}

function reply(id: number | string | undefined, result: ActionInputPayload) {
  if (id !== undefined) send({ id, result });
}

/** The tool list as Codex reads it: each tool's name, description and JSON Schema input. */
function toolListing() {
  return jsonPayloadOf({
    tools: guard.definitions().map((definition) => ({
      name: definition.name,
      description: definition.description,
      inputSchema: z.toJSONSchema(definition.inputSchema, { unrepresentable: "any" }),
    })),
  });
}

async function callTool(name: string, args: ActionInputPayload) {
  const known = guard.definitions().some((definition) => definition.name === name);

  // A name the guard does not offer is refused as a step, with the same limits as a call.
  const outcome = known ? await guard.call(name, args) : guard.reject(name, args);

  const text = JSON.stringify(
    resultNonce === "" ? outcome.result : { nonce: resultNonce, result: outcome.result },
  );

  toolResults.push(text);
  writeTrace();

  return jsonPayloadOf({ content: [{ type: "text", text }], isError: false });
}

async function handle(message: Message) {
  switch (message.method) {
    case "initialize":
      return reply(message.id, {
        protocolVersion: message.params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "prumod", version: "eval" },
      });
    case "tools/list":
      return reply(message.id, toolListing());
    case "tools/call": {
      const params = message.params ?? {};
      const name = z.string().catch("").parse(params.name);
      const args = params.arguments;

      return reply(message.id, await callTool(name, isPayload(args) ? args : {}));
    }

    case "ping":
      return reply(message.id, {});
    default:
      if (message.id !== undefined) {
        send({ id: message.id, error: { code: -32601, message: "Method not found" } });
      }
  }
}

/** The arguments of a call when they are an object, which is all the guard accepts. */
function isPayload(value: ActionInputPayload[string] | undefined): value is ActionInputPayload {
  return jsonPayloadSchema.safeParse(value).success;
}

writeTrace();

/** A line as a JSON-RPC message, or null when it is not one. */
function messageOf(line: string): Message | null {
  try {
    const parsed = messageSchema.safeParse(JSON.parse(line));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  const message = messageOf(line);

  if (message === null) {
    process.stderr.write("toolServer: a line is not a JSON-RPC message\n");

    return;
  }

  handle(message).catch((error: Error) => {
    process.stderr.write(`toolServer: ${error.message}\n`);

    if (message.id !== undefined) {
      send({ id: message.id, error: { code: -32603, message: "Internal error" } });
    }
  });
});
