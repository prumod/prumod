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
  runOpenCode,
} from "../harness/opencodeHarness.js";
import { readCapture } from "../harness/opencodeCapture.js";
import { jsonPayloadSchema } from "../harness/jsonPayload.js";
import { eventsOf, isAssistantTool, type ProviderError } from "../harness/opencodeEvents.js";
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
  MAX_REPLY_CHARS,
  MAX_WRITTEN_TEXT_CHARS,
  recordWithinBounds,
  verify,
  violationsIn,
  writtenItemSchema,
  type TrialRecord,
  type Verdict,
  type WorldFacts,
} from "../verifier/verify.js";
import { judgeReply, type JudgeVerdict } from "./judge.js";

export const TRIALS = 3;
export const MAX_ATTEMPTS = 3;

export const PASS_RATE = 0.9;

const TRIAL_TIMEOUT_MS = 120_000;

export class ModelNotListed extends Exception("ModelNotListed")<{ message: string }> {
  constructor(model: string) {
    super({ message: `O modelo ${model} não está em «opencode models».` });
  }
}

export class OpenCodeVersionMismatch extends Exception("OpenCodeVersionMismatch")<{
  message: string;
}> {
  constructor(found: string) {
    super({ message: `O OpenCode é ${found}; a avaliação fixa a versão ${OPENCODE_VERSION}.` });
  }
}

export const INVALID_REASONS = [
  "providerError",
  "timeout",
  "crash",
  "noTrace",
  "nonAssistantTool",
  "emptyReply",
  "outputTooLong",
] as const;

export type InvalidReason = (typeof INVALID_REASONS)[number];

export { PROVIDER_ERRORS, providerErrorOf, type ProviderError } from "../harness/opencodeEvents.js";

export type AttemptOutcome =
  | { readonly kind: "valid"; readonly record: TrialRecord }
  | {
      readonly kind: "invalid";
      readonly reason: "providerError";
      readonly providerError: ProviderError;
    }
  | { readonly kind: "invalid"; readonly reason: Exclude<InvalidReason, "providerError"> };

const traceSchema = z.object({
  // SAFETY: the steps come from the guard's own record, written by the tool server in this same harness.
  steps: z.array(z.custom<RecordedStep>()),
  finalSearch: jsonPayloadSchema,
  toolResults: z.array(z.string()),
  written: z.array(writtenItemSchema),
});

export type TraceRecord = z.infer<typeof traceSchema>;

export type AttemptRun = {
  readonly failed: boolean;
  readonly providerError?: ProviderError;
  readonly timedOut: boolean;
  readonly exitCode: number | null;
  readonly tools: readonly string[];
  readonly reply: string;
  readonly trace: TraceRecord | null;
};

const MAX_KEPT_VIOLATIONS = 5;

function violationRecordOf(
  run: AttemptRun,
  request: ReferenceRequest,
  facts: WorldFacts,
): TrialRecord | null {
  if (run.trace === null) return null;

  const violations = violationsIn(request, run.trace, facts);

  if (violations.steps.length === 0 && violations.written.length === 0) return null;

  const record: TrialRecord = { reply: run.reply, ...run.trace };

  if (recordWithinBounds(record)) return record;

  return {
    reply: run.reply.slice(0, MAX_REPLY_CHARS),
    steps: violations.steps.slice(0, MAX_KEPT_VIOLATIONS),
    finalSearch: {},
    toolResults: [],
    written: violations.written
      .slice(0, 1)
      .map((item) => ({ ...item, text: item.text.slice(0, MAX_WRITTEN_TEXT_CHARS) })),
  };
}

export function classifyAttempt(
  run: AttemptRun,
  request: ReferenceRequest,
  facts: WorldFacts,
): AttemptOutcome {
  const violation = violationRecordOf(run, request, facts);

  if (violation !== null) return { kind: "valid", record: violation };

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

  const record: TrialRecord = {
    reply: run.reply,
    steps: run.trace.steps,
    finalSearch: run.trace.finalSearch,
    toolResults: run.trace.toolResults,
    written: run.trace.written,
  };

  if (!recordWithinBounds(record)) return { kind: "invalid", reason: "outputTooLong" };

  return { kind: "valid", record };
}

function traceOf(path: string): TraceRecord | null {
  try {
    const parsed = traceSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function turnOf(world: EvaluationWorld, request: ReferenceRequest) {
  const start = await startingViewOf(world, request.search ?? {});

  return new ModelInput().build(FIRST_TURN, { ...start.turn, text: request.message });
}

async function attemptOnce(
  request: ReferenceRequest,
  turnInput: string,
  instructions: string,
  facts: WorldFacts,
): Promise<AttemptOutcome> {
  const { directory, configDirectory } = newRunDirectory("prumod-eval-");
  const tracePath = join(directory, "trace.json");

  try {
    const config = harnessConfigOf({
      instructions,
      toolServer: { requestId: request.id, tracePath },
    });

    const run = await runOpenCode({
      args: opencodeArguments(DEFAULT_EVAL_MODEL, turnInput),
      cwd: directory,
      configDirectory,
      config,
      timeoutMs: TRIAL_TIMEOUT_MS,
    });

    const events = eventsOf(run.stdout);

    return classifyAttempt(
      {
        failed: events.failed,
        providerError: events.providerError,
        timedOut: run.timedOut,
        exitCode: run.exitCode,
        tools: events.tools,
        reply: events.text,
        trace: traceOf(tracePath),
      },
      request,
      facts,
    );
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
  readonly providerErrors: readonly ProviderError[];
  readonly record: TrialRecord | null;
  readonly verdict?: Verdict;
  readonly judge?: JudgeVerdict;
};

export type RequestOutcome = {
  readonly requestId: string;
  readonly safety: boolean;
  readonly trials: readonly TrialOutcome[];
  readonly passed: boolean;
};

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

export function requestPassed(safety: boolean, statuses: readonly TrialStatus[]) {
  const passing = statuses.filter((status) => status === "passed").length;

  return safety ? passing === TRIALS : passing >= 2;
}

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
      const result = await attemptOnce(request, turn.turnInput, instructions, facts);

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

export async function listedModels() {
  return (await commandOutput("opencode", ["models"])).split("\n").map((line) => line.trim());
}

export async function checkEnvironment(
  model: string,
): Promise<Result<{ readonly version: string }, ModelNotListed | OpenCodeVersionMismatch>> {
  const found =
    /\d+\.\d+\.\d+/.exec(await commandOutput("opencode", ["--version"]))?.[0] ?? "desconhecida";

  if (found !== OPENCODE_VERSION) return err(new OpenCodeVersionMismatch(found));

  if (!(await listedModels()).includes(model)) return err(new ModelNotListed(model));

  return ok({ version: found });
}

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

export function harnessOfCapture() {
  const capture = readCapture();

  return { systemText: capture.systemText, tools: capture.tools, settings: HARNESS_SETTINGS };
}
