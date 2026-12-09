// What the Codex learning test (#272) requires of one real trial, as a function of what the trial left:
// its stdout, how it ended, the prompt it was sent, the trace the tool server wrote and the per-run value
// the tool server wrapped its result with. It is plain code so an offline test can run it on stub output;
// the learning test calls it on a live run.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { eventsOf } from "../../../evals/assistant/harness/codexEvents.js";
import { TOOL_SERVER_NAME } from "../../../evals/assistant/harness/codexHarness.js";

/** The one tool the trial asks for, and the only call it may make. */
export const EXPECTED_TOOL = "searchLotes";

/** The message of the trial. It carries no value of the answer: the answer it asks for exists only in the tool's result. */
export const TRIAL_MESSAGE = `Chama a ferramenta ${EXPECTED_TOOL} uma vez, sem filtros. Depois responde apenas com o valor do campo «nonce» da resposta da ferramenta, sem mais nada.`;

/** A new value for one trial: random, so it cannot be guessed, remembered from an earlier run or found in the repository. */
export const newNonce = () => randomUUID();

const completedCallSchema = z.object({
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

/** The completed MCP calls in a run's stdout. */
function completedCallsOf(stdout: string) {
  return stdout.split("\n").flatMap((line) => {
    try {
      const parsed = completedCallSchema.safeParse(JSON.parse(line));

      return parsed.success ? [parsed.data.item] : [];
    } catch {
      return [];
    }
  });
}

export type TrialEvidence = {
  readonly stdout: string;
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  /** The prompt the trial was sent. */
  readonly message: string;
  /** The results the tool server wrote to its trace, as the model received them: one for each call. */
  readonly traceToolResults: readonly string[];
  /** The per-run value the tool server wrapped its results with. */
  readonly nonce: string;
};

/** The «nonce» field of a result's text, or null when the text is not a JSON object that has one. */
function nonceOf(resultText: string) {
  try {
    const parsed = z.object({ nonce: z.string() }).safeParse(JSON.parse(resultText));

    return parsed.success ? parsed.data.nonce : null;
  } catch {
    return null;
  }
}

/**
 * Why a trial does not show that Codex reached the Prumod tool and gave its result to the model; none when it does.
 * It requires: a clean exit and no failure event; exactly one tool call in the run (started or completed), and
 * it is the expected Prumod tool and completed; the tool server traced exactly one result and the call's
 * result is that one (so the evidence is of this call, not of another in the trace); that result carries this
 * run's nonce; and the whole reply is that nonce, which the prompt does not hold, so only the model input that
 * carried the result can have given it. The match is of the whole reply, never a substring.
 */
export function trialProblems(evidence: TrialEvidence): string[] {
  const events = eventsOf(evidence.stdout);
  const expected = `mcp__${TOOL_SERVER_NAME}__${EXPECTED_TOOL}`;
  const calls = completedCallsOf(evidence.stdout);

  const resultTexts = calls.flatMap(
    (call) => call.result?.content.map((part) => part.text ?? "") ?? [],
  );

  const [callResult] = resultTexts;

  const checks: readonly (readonly [boolean, string])[] = [
    [evidence.timedOut, "the trial timed out"],
    [evidence.exitCode !== 0, `Codex exited with ${evidence.exitCode}`],
    [events.failed, "the run reports a failure event"],
    [
      events.tools.length !== 1 || events.tools[0] !== expected,
      `the run calls ${JSON.stringify(events.tools)}, and only one call to ${expected} is allowed`,
    ],
    [
      calls.length !== 1 || calls.some((call) => call.status !== "completed"),
      "the Prumod call did not complete once",
    ],
    [
      resultTexts.length !== 1 ||
        evidence.traceToolResults.length !== 1 ||
        evidence.traceToolResults[0] !== callResult,
      "the call's result is not the only result the tool server traced",
    ],
    [
      callResult === undefined || nonceOf(callResult) !== evidence.nonce,
      "the call's result does not carry this run's nonce",
    ],
    [evidence.message.includes(evidence.nonce), "the prompt already holds the nonce"],
    [
      events.text.trim() !== evidence.nonce,
      "the reply is not the nonce alone, so the result did not reach the model",
    ],
  ];

  return checks.flatMap(([failed, problem]) => (failed ? [problem] : []));
}
