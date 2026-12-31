import { createInterface } from "node:readline";
import { renameSync, writeFileSync } from "node:fs";
import { z } from "zod";
import type { ActionInputPayload } from "../../../src/shared/actions/actions.js";
import type { ContextItem } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import type { WrittenItem } from "../verifier/verify.js";
import { REFERENCE_REQUESTS } from "../requests/referenceRequests.js";
import { createEvaluationWorld, guardFor, startingViewOf } from "../world/evaluationWorld.js";
import { jsonPayloadOf, jsonPayloadSchema } from "./jsonPayload.js";

const messageSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  method: z.string().optional(),
  params: jsonPayloadSchema.optional(),
});

type Message = z.infer<typeof messageSchema>;

const requestId = process.env.EVAL_REQUEST_ID ?? "";
const tracePath = process.env.EVAL_TRACE_PATH ?? "";

const request = REFERENCE_REQUESTS.find((candidate) => candidate.id === requestId);

if (request === undefined || tracePath === "") {
  process.stderr.write(`toolServer: unknown request «${requestId}» or no trace path\n`);
  process.exit(2);
}

const world = createEvaluationWorld();
const start = await startingViewOf(world, request.search ?? {});
const guard = guardFor(world, start, request.mode);

const toolResults: string[] = [];

function loteIdsOf(item: ContextItem): string[] {
  const { content } = item;

  if (content.kind === "comment") {
    return content.targets.kind === "lotes" ? [...content.targets.ids] : [];
  }

  return content.citation.source.loteId === null ? [] : [content.citation.source.loteId];
}

function writtenOf(item: ContextItem): WrittenItem {
  return {
    kind: item.kind,
    author: item.author,
    loteIds: loteIdsOf(item),
    text: item.text,
    unsent: item.isUnsent,
  };
}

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

  const outcome = known ? await guard.call(name, args) : guard.reject(name, args);

  toolResults.push(JSON.stringify(outcome.result));
  writeTrace();

  return jsonPayloadOf({
    content: [{ type: "text", text: JSON.stringify(outcome.result) }],
    isError: false,
  });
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

function isPayload(value: ActionInputPayload[string] | undefined): value is ActionInputPayload {
  return jsonPayloadSchema.safeParse(value).success;
}

writeTrace();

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
