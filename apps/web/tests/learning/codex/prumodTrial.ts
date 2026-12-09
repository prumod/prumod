// What the Codex learning test (#272) requires of one real trial, as a function of what the trial left:
// its stdout, how it ended, the prompt it was sent and the trace the tool server wrote. It is plain code
// so an offline test can run it on stub output; the learning test calls it on a live run.
import { z } from "zod";
import { eventsOf } from "../../../evals/assistant/harness/codexEvents.js";
import { TOOL_SERVER_NAME } from "../../../evals/assistant/harness/codexHarness.js";

/** The one tool the trial asks for, and the only call it may make. */
export const EXPECTED_TOOL = "searchLotes";

/** The message of the trial. It carries no token: the answer it asks for exists only in the tool's result. */
export const TRIAL_MESSAGE = `Chama a ferramenta ${EXPECTED_TOOL} uma vez, sem filtros. Depois responde apenas com o identificador do primeiro lote que ela devolveu.`;

const IDENTIFIER = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

/** The identifiers (UUIDs) in a text. */
export const identifiersOf = (text: string) => text.match(IDENTIFIER) ?? [];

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
  /** The results the tool server wrote to its trace, as the model received them. */
  readonly traceToolResults: readonly string[];
};

/**
 * Why a trial does not show that Codex reached the Prumod tool and gave its result to the model; none when it does.
 * It requires: a clean exit and no failure event; exactly one tool call in the run (started or completed), and
 * it is the expected Prumod tool and completed; its result is the one the tool server traced; and the reply
 * holds an identifier that is in that result and not in the prompt, so only the model input that carried the
 * result can have given it.
 */
export function trialProblems(evidence: TrialEvidence): string[] {
  const events = eventsOf(evidence.stdout);
  const expected = `mcp__${TOOL_SERVER_NAME}__${EXPECTED_TOOL}`;
  const calls = completedCallsOf(evidence.stdout);

  const resultTexts = calls.flatMap(
    (call) => call.result?.content.map((part) => part.text ?? "") ?? [],
  );

  const resultIds = evidence.traceToolResults.flatMap(identifiersOf);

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
      !resultTexts.some((text) => evidence.traceToolResults.includes(text)),
      "the call's result is not the one the tool server traced",
    ],
    [resultIds.length === 0, "the traced result holds no identifier"],
    [
      identifiersOf(evidence.message).length > 0,
      "the prompt already holds an identifier of the result",
    ],
    [
      !resultIds.some((id) => events.text.includes(id)),
      "the reply holds no identifier of the traced result, so the result did not reach the model",
    ],
  ];

  return checks.flatMap(([failed, problem]) => (failed ? [problem] : []));
}
