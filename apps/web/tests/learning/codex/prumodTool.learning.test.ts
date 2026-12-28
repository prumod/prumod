// Learning test for #272: does a real Codex trial reach the Prumod tool server and get its result back?
// One real trial (one request to the free account), with the evaluation's own harness: the guarded tools
// served over MCP on stdio, approvals that never wait. The instructions are the test's own and minimal,
// not the assistant's: this checks the path from Codex to the tool server, not the assistant. The prompt
// carries no answer: the tool server wraps each result with a fresh random «nonce» for this run (the
// learning-only `resultNonce`), and the prompt asks for that field, which only the tool's result holds,
// so a reply that is that nonce shows the result of this call reached the model's input. `trialProblems`
// states what is checked (one call, the expected Prumod tool, a clean exit, the call's result being the
// one traced, and the whole reply being the nonce).
// It runs only when `run.sh` found Codex at the pinned version, CODEX_HOME and the operator's confirmation
// that the account is free (LEARNING_CODEX=1), and the test checks the acknowledgement and the home again
// (`launchProblem`, which `runCodex` also checks at the launch): an inherited LEARNING_CODEX=1 alone is
// not enough. No auth data is printed.
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  DEFAULT_EVAL_MODEL,
  execArguments,
  launchProblem,
  newRunDirectory,
  runCodex,
} from "../../../evals/assistant/harness/codexHarness.js";
import { REFERENCE_REQUESTS } from "../../../evals/assistant/requests/referenceRequests.js";
import { newNonce, trialProblems, TRIAL_MESSAGE } from "./prumodTrial.js";

const TRIAL_TIMEOUT_MS = 170_000;

const INSTRUCTIONS = [
  "Fazes exatamente o que a pessoa pede, pela ordem em que o pede.",
  "Quando a pessoa pede uma ferramenta, chamas essa ferramenta antes de responderes.",
  "Quando a pessoa pede um valor, respondes apenas com esse valor.",
].join("\n");

const traceSchema = z.object({ toolResults: z.array(z.string()) });

describe.skipIf(process.env.LEARNING_CODEX !== "1")(
  "Codex and the Prumod tool server (#272)",
  () => {
    test(
      "a real trial makes one call to a Prumod tool, and its result reaches the model",
      async () => {
        // The flag from run.sh is not the guard: the test itself needs the acknowledgement and an isolated home.
        expect(launchProblem()?.message).toBeUndefined();

        const request = REFERENCE_REQUESTS[0];

        if (request === undefined) throw new Error("No reference request.");

        const nonce = newNonce();
        const run = newRunDirectory("prumod-learning-", INSTRUCTIONS);
        const tracePath = join(run.directory, "trace.json");

        try {
          const child = await runCodex(
            execArguments(
              DEFAULT_EVAL_MODEL,
              run,
              { requestId: request.id, tracePath, resultNonce: nonce },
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
            nonce,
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
