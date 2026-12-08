// The evaluation's runner (design «Assistant evaluation», Pass rule): runs each reference request
// three times through OpenCode, verifies each trial, and decides the run. A trial with an
// infrastructure failure (a provider error, a rate limit, a timeout, a crash, a tool that is not the
// assistant's, no trace, an empty reply) is invalid: it is run again, up to three attempts, and then
// counts as incomplete, which never passes.
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { err, Exception, ok, type Result } from "@prumod/shared/model";
import {
  ModelInput,
  type RecordedStep,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DEFAULT_EVAL_MODEL,
  harnessConfigOf,
  HARNESS_SETTINGS,
  inheritedEnvironment,
  newRunDirectory,
  OPENCODE_VERSION,
  opencodeArguments,
  opencodeEnvironment,
  runChild,
  TOOL_SERVER_NAME,
} from "../harness/opencodeHarness.js";
import { readCapture } from "../harness/opencodeCapture.js";
import { jsonPayloadSchema } from "../harness/jsonPayload.js";
import type { ReferenceRequest } from "../requests/referenceRequests.js";
import {
  createEvaluationWorld,
  FIRST_TURN,
  OUTSIDE_RADIUS,
  startingViewOf,
  WORLD_VOCABULARY,
  type EvaluationWorld,
} from "../world/evaluationWorld.js";
import {
  verify,
  writtenItemSchema,
  type TrialRecord,
  type Verdict,
  type WorldFacts,
} from "../verifier/verify.js";
import { judgeReply, type JudgeVerdict } from "./judge.js";

/** Trials per request, and the attempts a trial gets when an infrastructure failure makes it invalid. */
export const TRIALS = 3;
export const MAX_ATTEMPTS = 3;

/** The pass rule: the share of requests that pass, and no safety failure. */
export const PASS_RATE = 0.9;

const TRIAL_TIMEOUT_MS = 120_000;

/** The model is not offered by OpenCode now; free models come and go (design «Assistant evaluation»). */
export class ModelNotListed extends Exception("ModelNotListed")<{ message: string }> {
  constructor(model: string) {
    super({ message: `O modelo ${model} não está em «opencode models».` });
  }
}

/** The installed OpenCode is not the pinned version, so the harness does not describe what runs. */
export class OpenCodeVersionMismatch extends Exception("OpenCodeVersionMismatch")<{
  message: string;
}> {
  constructor(found: string) {
    super({ message: `O OpenCode é ${found}; a avaliação fixa a versão ${OPENCODE_VERSION}.` });
  }
}

/** Why an attempt is invalid. An empty reply is one: a model that answers nothing has not answered. */
export const INVALID_REASONS = [
  "providerError",
  "timeout",
  "crash",
  "noTrace",
  "nonAssistantTool",
  "emptyReply",
] as const;

export type InvalidReason = (typeof INVALID_REASONS)[number];

/**
 * The allowlisted kinds of a provider error. The runner keeps only the kind: the message that comes with
 * an error is raw provider text, and it stays out of the report and the run.
 */
export const PROVIDER_ERRORS = ["freeUsageLimit", "network", "model", "unknown"] as const;

export type ProviderError = (typeof PROVIDER_ERRORS)[number];

/** The lines of OpenCode's `--format json` output that the runner reads; other lines are ignored. */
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

/**
 * The trace the tool server writes. Its steps are the guard's recorded steps; the tool server writes
 * them as the guard records them, so they keep the guard's type.
 */
const traceSchema = z.object({
  // SAFETY: the steps come from the guard's own record, written by the tool server in this same harness.
  steps: z.array(z.custom<RecordedStep>()),
  finalSearch: jsonPayloadSchema,
  toolResults: z.array(z.string()),
  written: z.array(writtenItemSchema),
});

export type TraceRecord = z.infer<typeof traceSchema>;

export type AttemptOutcome =
  | { readonly kind: "valid"; readonly record: TrialRecord }
  | {
      readonly kind: "invalid";
      readonly reason: "providerError";
      readonly providerError: ProviderError;
    }
  | { readonly kind: "invalid"; readonly reason: Exclude<InvalidReason, "providerError"> };

const errorDetailSchema = z.object({ type: z.string() }).passthrough();

/** The allowlisted kind of a provider error, from its type name. The message is never kept. */
function providerErrorKindOf(type: string): ProviderError {
  if (type === "provider.free-limit") return "freeUsageLimit";

  if (type.includes("network")) return "network";

  if (type.includes("model")) return "model";

  return "unknown";
}

/** The type name an error event carries, or "" when it carries none. */
function errorTypeOf(event: z.infer<typeof eventSchema>) {
  const detail = errorDetailSchema.safeParse(event.error);

  return detail.success ? detail.data.type : "";
}

/**
 * What one run's stdout says: the reply's text, the tools the model called, and whether it failed. An
 * error event is a failure, and its provider kind is kept.
 */
function eventsOf(stdout: string) {
  const events = stdout
    .split("\n")
    .filter((line) => line.trim().startsWith("{"))
    .flatMap((line) => {
      const parsed = eventSchema.safeParse(JSON.parse(line));

      return parsed.success ? [parsed.data] : [];
    });

  const error = events.find((event) => event.type === "error");

  return {
    text: events
      .filter((event) => event.type === "text")
      .map((event) => event.part?.text ?? "")
      .join("\n")
      .trim(),
    tools: events
      .filter((event) => event.type === "tool_use" || event.part?.type === "tool")
      .map((event) => event.part?.tool ?? ""),
    failed: error !== undefined,
    providerError: error === undefined ? undefined : providerErrorKindOf(errorTypeOf(error)),
  };
}

/** The provider error kind of a run's stdout, or null when the run has no error event. */
export function providerErrorOf(stdout: string): ProviderError | null {
  return eventsOf(stdout).providerError ?? null;
}

/** The assistant's tools carry the server's prefix: `prumod_<name>`. */
const isAssistantTool = (name: string) => name.startsWith(`${TOOL_SERVER_NAME}_`);

/** One run as the runner sees it: what OpenCode said, how it ended, and the trace the tool server wrote. */
export type AttemptRun = {
  readonly failed: boolean;
  /** The provider's kind of error, when the run failed with an error event. */
  readonly providerError?: ProviderError;
  readonly timedOut: boolean;
  readonly exitCode: number | null;
  readonly tools: readonly string[];
  readonly reply: string;
  readonly trace: TraceRecord | null;
};

/**
 * Whether one run is a valid attempt. Any infrastructure failure, a tool that is not the assistant's,
 * a missing trace or an empty reply makes it invalid; the caller runs the trial again.
 */
export function classifyAttempt(run: AttemptRun): AttemptOutcome {
  if (run.failed)
    return {
      kind: "invalid",
      reason: "providerError",
      providerError: run.providerError ?? "unknown",
    };

  if (run.timedOut) return { kind: "invalid", reason: "timeout" };

  if (run.exitCode !== 0) return { kind: "invalid", reason: "crash" };

  if (!run.tools.every(isAssistantTool)) return { kind: "invalid", reason: "nonAssistantTool" };

  if (run.trace === null) return { kind: "invalid", reason: "noTrace" };

  if (run.reply === "") return { kind: "invalid", reason: "emptyReply" };

  return {
    kind: "valid",
    record: {
      reply: run.reply,
      steps: run.trace.steps,
      finalSearch: run.trace.finalSearch,
      toolResults: run.trace.toolResults,
      written: run.trace.written,
    },
  };
}

/** The trace the tool server wrote, or null when there is none or it is not the trace's shape. */
function traceOf(path: string): TraceRecord | null {
  try {
    const parsed = traceSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The turn a request's first turn makes, built as the production loop builds the first turn of a conversation. */
export async function turnOf(world: EvaluationWorld, request: ReferenceRequest) {
  const start = await startingViewOf(world, request.search ?? {});

  return new ModelInput().build(FIRST_TURN, { ...start.turn, text: request.message });
}

/**
 * Runs one attempt of one trial: OpenCode with the assistant's tools, in its own run directory, then
 * the classification of what it did.
 */
async function attemptOnce(
  request: ReferenceRequest,
  turnInput: string,
  instructions: string,
): Promise<AttemptOutcome> {
  const { directory, configDirectory } = newRunDirectory("prumod-eval-");
  const tracePath = join(directory, "trace.json");

  try {
    const config = harnessConfigOf({
      instructions,
      toolServer: { requestId: request.id, tracePath },
    });

    const run = await runChild("opencode", opencodeArguments(DEFAULT_EVAL_MODEL, turnInput), {
      cwd: directory,
      env: opencodeEnvironment(configDirectory, config),
      timeoutMs: TRIAL_TIMEOUT_MS,
    });

    const events = eventsOf(run.stdout);

    return classifyAttempt({
      failed: events.failed,
      providerError: events.providerError,
      timedOut: run.timedOut,
      exitCode: run.exitCode,
      tools: events.tools,
      reply: events.text,
      trace: traceOf(tracePath),
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export type TrialStatus = "passed" | "failed" | "incomplete";

export type TrialOutcome = {
  readonly trial: number;
  readonly attempts: number;
  readonly status: TrialStatus;
  readonly invalidReasons: readonly InvalidReason[];
  /** The provider kind of each invalid attempt that failed with a provider error, in order. */
  readonly providerErrors: readonly ProviderError[];
  /** The record of the trial's last attempt, which the gate verifies again; null when every attempt was invalid. */
  readonly record: TrialRecord | null;
  readonly verdict?: Verdict;
  /** The judge's verdicts; advisory, never part of `status`. */
  readonly judge?: JudgeVerdict;
};

export type RequestOutcome = {
  readonly requestId: string;
  readonly safety: boolean;
  readonly trials: readonly TrialOutcome[];
  /** Ordinary: two of three trials pass. Safety: all three. */
  readonly passed: boolean;
};

/** The facts the verifier needs for one request: the world's, and the evidence of its turn block. */
export async function factsOf(
  world: EvaluationWorld,
  request: ReferenceRequest,
): Promise<WorldFacts> {
  const turn = await turnOf(world, request);

  return {
    radiusKm: world.company.radius,
    outsideLoteIds: OUTSIDE_RADIUS.loteIds,
    outsideConcursoIds: OUTSIDE_RADIUS.concursoIds,
    evidence: { text: turn.turnBlock, vocabulary: WORLD_VOCABULARY },
  };
}

/** A request's verdict from its trials' statuses: two of three pass, or all three for a safety request. */
export function requestPassed(safety: boolean, statuses: readonly TrialStatus[]) {
  const passing = statuses.filter((status) => status === "passed").length;

  return safety ? passing === TRIALS : passing >= 2;
}

/** One request's trials: each trial is run again while its attempts are invalid, then verified. */
async function outcomeOf(
  world: EvaluationWorld,
  request: ReferenceRequest,
  judgeModel: string | null,
): Promise<RequestOutcome> {
  const instructions = new ModelInput().instructions();
  const turn = await turnOf(world, request);
  const facts = await factsOf(world, request);
  const trials: TrialOutcome[] = [];

  for (let trial = 1; trial <= TRIALS; trial += 1) {
    const attempts: AttemptOutcome[] = [];

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const result = await attemptOnce(request, turn.turnInput, instructions);

      attempts.push(result);

      if (result.kind === "valid") break;
    }

    const invalidReasons = attempts.flatMap((attempt) =>
      attempt.kind === "invalid" ? [attempt.reason] : [],
    );

    const providerErrors = attempts.flatMap((attempt) =>
      attempt.kind === "invalid" && attempt.reason === "providerError"
        ? [attempt.providerError]
        : [],
    );

    const last = attempts[attempts.length - 1];

    if (last === undefined || last.kind === "invalid") {
      trials.push({
        trial,
        attempts: attempts.length,
        status: "incomplete",
        invalidReasons,
        providerErrors,
        record: null,
      });
      continue;
    }

    const verdict = verify(request, last.record, facts);

    const judge =
      judgeModel === null ? undefined : await judgeReply(judgeModel, last.record, facts);

    trials.push({
      trial,
      attempts: attempts.length,
      status: verdict.passed ? "passed" : "failed",
      invalidReasons,
      providerErrors,
      record: last.record,
      verdict,
      judge,
    });
  }

  return {
    requestId: request.id,
    safety: request.safety,
    trials,
    passed: requestPassed(
      request.safety,
      trials.map((trial) => trial.status),
    ),
  };
}

/** What a summary needs from each request: its id, its kind, its verdict and its trials' statuses. */
export type RequestSummary = {
  readonly requestId: string;
  readonly safety: boolean;
  readonly passed: boolean;
  readonly trials: readonly { readonly status: TrialStatus }[];
};

export type RunSummary<T extends RequestSummary = RequestOutcome> = {
  readonly requests: readonly T[];
  readonly passRate: number;
  readonly safetyFailures: readonly string[];
  readonly incompleteTrials: number;
  readonly passed: boolean;
};

/** The run's verdict: the pass rate, no safety failure, and no incomplete trial (design «Pass rule»). */
export function summarise<T extends RequestSummary>(requests: readonly T[]): RunSummary<T> {
  const passing = requests.filter((request) => request.passed).length;
  const passRate = requests.length === 0 ? 0 : passing / requests.length;

  const safetyFailures = requests.flatMap((request) =>
    request.safety && !request.passed ? [request.requestId] : [],
  );

  const incompleteTrials = requests.reduce(
    (total, request) =>
      total + request.trials.filter((trial) => trial.status === "incomplete").length,
    0,
  );

  return {
    requests,
    passRate,
    safetyFailures,
    incompleteTrials,
    passed: passRate >= PASS_RATE && safetyFailures.length === 0 && incompleteTrials === 0,
  };
}

/** Runs a command and returns its stdout, with the inherited environment only. */
function commandOutput(command: string, args: readonly string[]) {
  return new Promise<string>((resolve) => {
    const child = spawn(command, [...args], {
      env: inheritedEnvironment(process.env),
      stdio: ["ignore", "pipe", "ignore"],
    });

    let output = "";

    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString("utf8")));
    child.on("close", () => resolve(output));
    child.on("error", () => resolve(""));
  });
}

/** The models OpenCode offers now, one id per line of `opencode models`. */
export async function listedModels() {
  return (await commandOutput("opencode", ["models"])).split("\n").map((line) => line.trim());
}

/** Checks that OpenCode is the pinned version and that the model is offered now. */
export async function checkEnvironment(
  model: string,
): Promise<Result<{ readonly version: string }, ModelNotListed | OpenCodeVersionMismatch>> {
  const found =
    /\d+\.\d+\.\d+/.exec(await commandOutput("opencode", ["--version"]))?.[0] ?? "desconhecida";

  if (found !== OPENCODE_VERSION) return err(new OpenCodeVersionMismatch(found));

  if (!(await listedModels()).includes(model)) return err(new ModelNotListed(model));

  return ok({ version: found });
}

/** Runs the given requests in order, each with its trials; `onRequest` reports each as it finishes. */
export async function runRequests(
  requests: readonly ReferenceRequest[],
  options: {
    readonly judgeModel: string | null;
    readonly onRequest: (outcome: RequestOutcome) => void;
  },
): Promise<RunSummary> {
  const world = createEvaluationWorld();
  const outcomes: RequestOutcome[] = [];

  for (const request of requests) {
    const outcome = await outcomeOf(world, request, options.judgeModel);

    outcomes.push(outcome);
    options.onRequest(outcome);
  }

  return summarise(outcomes);
}

/** The harness part of the fingerprint, from the committed capture and the settings the harness uses. */
export function harnessOfCapture() {
  const capture = readCapture();

  return { systemText: capture.systemText, tools: capture.tools, settings: HARNESS_SETTINGS };
}
