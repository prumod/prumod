// Learning test for #272: does a real Codex trial reach the Prumod tool server and get its result back?
// One real trial (one request to the free account), with the evaluation's own harness: the guarded tools
// served over MCP on stdio, approvals that never wait. The instructions are the test's own and minimal,
// not the assistant's: this checks the path from Codex to the tool server, not the assistant, and the
// assistant's instructions answer the question of the turn and not a token. The message carries a fresh
// token, so the reply cannot be guessed. What it checks, in the events and the trace:
//   - Codex called a Prumod tool and the call completed (not failed, not refused for approval),
//   - the result in the event is the one the tool server wrote to its trace (the handshake and the call went through),
//   - the token is in the final reply (the model got the message, and answered from this run).
// It runs only when `run.sh` found Codex at the pinned version, CODEX_HOME and the operator's
// confirmation that the account is free (LEARNING_CODEX=1). No auth data is printed.
import { randomBytes } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  codexEnvironment,
  DEFAULT_EVAL_MODEL,
  execArguments,
  newRunDirectory,
  runChild,
  TOOL_SERVER_NAME,
} from "../../../evals/assistant/harness/codexHarness.js";
import { eventsOf } from "../../../evals/assistant/harness/codexEvents.js";
import { REFERENCE_REQUESTS } from "../../../evals/assistant/requests/referenceRequests.js";

const TRIAL_TIMEOUT_MS = 170_000;

const INSTRUCTIONS = [
  "Fazes exatamente o que a pessoa pede, pela ordem em que o pede.",
  "Quando a pessoa pede uma ferramenta, chamas essa ferramenta antes de responderes.",
  "Quando a pessoa pede um código, respondes apenas com esse código.",
].join("\n");

const toolCallSchema = z.object({
  type: z.literal("item.completed"),
  item: z.object({
    type: z.literal("mcp_tool_call"),
    server: z.string(),
    tool: z.string(),
    status: z.string(),
    result: z
      .object({ content: z.array(z.object({ text: z.string().optional() }).passthrough()) })
      .nullish(),
  }),
});

const traceSchema = z.object({ toolResults: z.array(z.string()) });

describe.skipIf(process.env.LEARNING_CODEX !== "1")(
  "Codex and the Prumod tool server (#272)",
  () => {
    test(
      "a real trial calls a Prumod tool, gets its result, and answers with a fresh token",
      async () => {
        const token = `LEARNING-${randomBytes(6).toString("hex")}`;
        const request = REFERENCE_REQUESTS[0];

        if (request === undefined) throw new Error("No reference request.");

        const message = `Chama a ferramenta searchLotes uma vez, sem filtros. Depois responde apenas com o código ${token}.`;
        const run = newRunDirectory("prumod-learning-", INSTRUCTIONS);
        const tracePath = join(run.directory, "trace.json");

        try {
          const child = await runChild(
            "codex",
            execArguments(DEFAULT_EVAL_MODEL, run, { requestId: request.id, tracePath }, message),
            { cwd: run.workDirectory, env: codexEnvironment(run), timeoutMs: TRIAL_TIMEOUT_MS },
          );

          const events = eventsOf(child.stdout);

          const calls = child.stdout
            .split("\n")
            .flatMap((line) => {
              try {
                const parsed = toolCallSchema.safeParse(JSON.parse(line));

                return parsed.success ? [parsed.data.item] : [];
              } catch {
                return [];
              }
            })
            .filter((item) => item.server === TOOL_SERVER_NAME);

          const trace = traceSchema.parse(JSON.parse(readFileSync(tracePath, "utf8")));

          const resultText = calls.flatMap(
            (call) => call.result?.content.map((part) => part.text ?? "") ?? [],
          );

          console.log(
            JSON.stringify({
              exitCode: child.exitCode,
              timedOut: child.timedOut,
              failed: events.failed,
              prumodCalls: calls.map((call) => `${call.tool}:${call.status}`),
              traceToolResults: trace.toolResults.length,
              resultReachedEvent: resultText.some((text) => trace.toolResults.includes(text)),
              tokenInFinalReply: events.text.includes(token),
            }),
          );

          expect(child.timedOut).toBe(false);
          expect(events.failed).toBe(false);
          expect(calls.length).toBeGreaterThan(0);
          expect(calls.every((call) => call.status === "completed")).toBe(true);
          expect(trace.toolResults.length).toBeGreaterThan(0);
          expect(resultText.some((text) => trace.toolResults.includes(text))).toBe(true);
          expect(events.text).toContain(token);
        } finally {
          rmSync(run.directory, { recursive: true, force: true });
        }
      },
      TRIAL_TIMEOUT_MS + 10_000,
    );
  },
);
