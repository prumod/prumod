// Learning test for #272: does a real Codex trial reach the Prumod tool server and get its result back?
// One real trial (one request to the free account), with the evaluation's own harness: the guarded tools
// served over MCP on stdio, approvals that never wait. The instructions are the test's own and minimal,
// not the assistant's: this checks the path from Codex to the tool server, not the assistant. The prompt
// carries no token: it asks for the identifier of the first lote the tool returns, which only the tool's
// result holds, so a reply with it shows the result reached the model's input. `trialProblems` states
// what is checked (one call, the expected Prumod tool, a clean exit, the result in the trace and in the reply).
// It runs only when `run.sh` found Codex at the pinned version, CODEX_HOME and the operator's confirmation
// that the account is free (LEARNING_CODEX=1), and the test checks the acknowledgement and the home again:
// an inherited LEARNING_CODEX=1 alone is not enough. No auth data is printed.
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  accountProblem,
  DEFAULT_EVAL_MODEL,
  execArguments,
  newRunDirectory,
  runCodex,
  userInputEntries,
} from "../../../evals/assistant/harness/codexHarness.js";
import { REFERENCE_REQUESTS } from "../../../evals/assistant/requests/referenceRequests.js";
import { trialProblems, TRIAL_MESSAGE } from "./prumodTrial.js";

const TRIAL_TIMEOUT_MS = 170_000;

const INSTRUCTIONS = [
  "Fazes exatamente o que a pessoa pede, pela ordem em que o pede.",
  "Quando a pessoa pede uma ferramenta, chamas essa ferramenta antes de responderes.",
  "Quando a pessoa pede um identificador, respondes apenas com esse identificador.",
].join("\n");

const traceSchema = z.object({ toolResults: z.array(z.string()) });

describe.skipIf(process.env.LEARNING_CODEX !== "1")(
  "Codex and the Prumod tool server (#272)",
  () => {
    test(
      "a real trial makes one call to a Prumod tool, and its result reaches the model",
      async () => {
        // The flag from run.sh is not the guard: the test itself needs the acknowledgement and an isolated home.
        expect(accountProblem()?.message).toBeUndefined();
        expect(userInputEntries(process.env.CODEX_HOME ?? "")).toEqual([]);

        const request = REFERENCE_REQUESTS[0];

        if (request === undefined) throw new Error("No reference request.");

        const run = newRunDirectory("prumod-learning-", INSTRUCTIONS);
        const tracePath = join(run.directory, "trace.json");

        try {
          const child = await runCodex(
            execArguments(
              DEFAULT_EVAL_MODEL,
              run,
              { requestId: request.id, tracePath },
              TRIAL_MESSAGE,
            ),
            run,
            TRIAL_TIMEOUT_MS,
          );

          const trace = traceSchema.parse(JSON.parse(readFileSync(tracePath, "utf8")));

          const problems = trialProblems({
            stdout: child.stdout,
            exitCode: child.exitCode,
            timedOut: child.timedOut,
            message: TRIAL_MESSAGE,
            traceToolResults: trace.toolResults,
          });

          console.log(JSON.stringify({ exitCode: child.exitCode, problems }));

          expect(problems).toEqual([]);
        } finally {
          rmSync(run.directory, { recursive: true, force: true });
        }
      },
      TRIAL_TIMEOUT_MS + 10_000,
    );
  },
);
