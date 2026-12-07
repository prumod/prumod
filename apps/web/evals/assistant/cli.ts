// The evaluation's command line (`bun run eval:assistant`, `bun run eval:assistant:capture`).
//   eval:assistant [--only <id,id>] [--no-judge] [--record]
//     Runs the reference requests through OpenCode with the default free model, verifies them, prints
//     the verdict, and with --record writes reports/assistant-evaluation.{json,md}. Exits 0 only when
//     the run passes. --record needs the whole set of requests: a report of part of it would not pass the gate.
//   eval:assistant:capture
//     Captures what OpenCode adds to a request, with no model call, into harness/opencode-capture.json.
// Calls a free model: it spends the free quota of OpenCode. CI never runs it; the gate reads the report.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ModelInput } from "../../src/pages/discovery/modules/assistant/assistant.js";
import { captureOpenCodeSurface, CAPTURE_PATH, writeCapture } from "./harness/opencodeCapture.js";
import { DEFAULT_EVAL_MODEL } from "./harness/opencodeHarness.js";
import { currentFingerprint, datasetHashOf } from "./fingerprint.js";
import { REFERENCE_REQUESTS, type ReferenceRequest } from "./requests/referenceRequests.js";
import { renderMarkdown, reportOf } from "./report/report.js";
import {
  checkEnvironment,
  listedModels,
  runRequests,
  type RequestOutcome,
  type TrialOutcome,
} from "./runner/evaluation.js";
import { judgeCandidates } from "./runner/judge.js";

const REPORTS_DIRECTORY = join(import.meta.dirname, "reports");
const REPORT_JSON = join(REPORTS_DIRECTORY, "assistant-evaluation.json");
const REPORT_MARKDOWN = join(REPORTS_DIRECTORY, "assistant-evaluation.md");

const USAGE = [
  "Uso:",
  "  bun run eval:assistant [--only <id,id>] [--no-judge] [--record]",
  "  bun run eval:assistant:capture",
].join("\n");

type RunOptions = {
  readonly only: readonly string[] | null;
  readonly judge: boolean;
  readonly record: boolean;
};

/** The run's options, or null when the command line is not one the run takes. */
function optionsOf(args: readonly string[]): RunOptions | null {
  const valueOf = (flag: string) => {
    const index = args.indexOf(flag);

    return index === -1 ? undefined : args[index + 1];
  };

  const only = valueOf("--only");

  // The model is not an option: the fingerprint describes the default model, which the report names.
  if (args.includes("--model")) return null;

  if (args.includes("--only") && (only === undefined || only.startsWith("--"))) return null;

  // A report is the whole run: a partial one would not pass the gate, so it is not written.
  if (args.includes("--record") && args.includes("--only")) return null;

  return {
    only: only === undefined ? null : only.split(",").map((id) => id.trim()),
    judge: !args.includes("--no-judge"),
    record: args.includes("--record"),
  };
}

/** The first free judge that OpenCode offers now, or null when none is offered or the judge is off. */
async function judgeModelOf(enabled: boolean) {
  if (!enabled) return null;

  const listed = await listedModels();

  return judgeCandidates().find((model) => listed.includes(model)) ?? null;
}

function selectedRequests(only: readonly string[] | null): readonly ReferenceRequest[] {
  return only === null
    ? REFERENCE_REQUESTS
    : REFERENCE_REQUESTS.filter((request) => only.includes(request.id));
}

/** A trial's status, with the reasons its invalid attempts failed, so a provider limit reads as one. */
function statusOf(trial: TrialOutcome) {
  return trial.status === "incomplete"
    ? `incomplete (${trial.invalidReasons.join(", ")})`
    : trial.status;
}

function progressOf(outcome: RequestOutcome) {
  const statuses = outcome.trials.map(statusOf).join(" / ");

  console.log(`${outcome.passed ? "passa " : "falha "} ${outcome.requestId} (${statuses})`);
}

async function runCommand(args: readonly string[]) {
  const options = optionsOf(args);

  if (options === null) {
    console.error(USAGE);

    return 2;
  }

  const environment = await checkEnvironment(DEFAULT_EVAL_MODEL);

  if (!environment.isOk) {
    console.error(environment.match({ ok: () => "", err: (error) => error.message }));

    return 2;
  }

  const judgeModel = await judgeModelOf(options.judge);
  const requests = selectedRequests(options.only);
  const opencodeVersion = environment.match({ ok: (value) => value.version, err: () => "" });

  console.log(
    `Modelo ${DEFAULT_EVAL_MODEL}; OpenCode ${opencodeVersion}; juiz ${judgeModel ?? "não usado"}`,
  );

  const summary = await runRequests(requests, { judgeModel, onRequest: progressOf });

  console.log(
    `Taxa ${(summary.passRate * 100).toFixed(1)} %; falhas de segurança: ${summary.safetyFailures.length}; trials incompletos: ${summary.incompleteTrials}; resultado: ${summary.passed ? "passa" : "não passa"}`,
  );

  if (options.record) {
    const report = reportOf(summary, {
      fingerprint: await currentFingerprint(),
      datasetHash: await datasetHashOf(),
      generatedAt: new Date().toISOString(),
      model: DEFAULT_EVAL_MODEL,
      opencodeVersion,
      judgeModel,
    });

    mkdirSync(REPORTS_DIRECTORY, { recursive: true });
    writeFileSync(REPORT_JSON, `${JSON.stringify(report, null, 2)}\n`);
    writeFileSync(REPORT_MARKDOWN, renderMarkdown(report));
    console.log(`Relatórios escritos em ${REPORTS_DIRECTORY}.`);
  }

  return summary.passed ? 0 : 1;
}

async function captureCommand() {
  const capture = await captureOpenCodeSurface(new ModelInput().instructions(), DEFAULT_EVAL_MODEL);

  writeCapture(capture);
  console.log(`Captura escrita em ${CAPTURE_PATH}.`);

  return 0;
}

export async function main(args: readonly string[]) {
  const [command = "run", ...rest] = args;

  if (command === "capture") return captureCommand();

  if (command === "run") return runCommand(rest);

  console.error(USAGE);

  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(await main(process.argv.slice(2)));
}
