// The evaluation's command line (`bun run eval:assistant`, `bun run eval:assistant:capture`).
//   eval:assistant [--only <id,id>] [--no-judge] [--record]
//     Runs the reference requests through Codex with the default model, verifies them, prints
//     the verdict, and with --record writes reports/assistant-evaluation.{json,md}. Exits 0 only when
//     the run passes. --record needs the whole set of requests: a report of part of it would not pass the gate.
//   eval:assistant:capture
//     Captures what Codex adds to a request, with no model call and an empty CODEX_HOME (no login, no
//     user configuration), into harness/codex-capture.json. It needs no acknowledgement: it runs only
//     `codex --version` and `codex debug prompt-input` in a home with no login, so it cannot spend quota.
// The run needs CODEX_HOME to name the folder with the Codex login, and PRUMOD_EVAL_FREE_ACCOUNT=confirmed:
// the Codex CLI does not show the account's plan, so the operator confirms that it is a free ChatGPT
// account, and the run spends that account's quota; CODEX_HOME must hold no AGENTS.md, AGENTS.override.md,
// hooks or configuration file, and the machine no system Codex configuration. Every function that starts Codex
// with the login checks all of this itself, at each launch (harness/codexHarness.ts, `launchProblem`). CI never runs it; the gate reads the report.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ModelInput } from "../../src/pages/discovery/modules/assistant/assistant.js";
import { captureCodexSurface, CAPTURE_PATH, writeCapture } from "./harness/codexCapture.js";
import { DEFAULT_EVAL_MODEL } from "./harness/codexHarness.js";
import { currentFingerprint, datasetHashOf } from "./fingerprint.js";
import { REFERENCE_REQUESTS, type ReferenceRequest } from "./requests/referenceRequests.js";
import { renderMarkdown, reportOf } from "./report/report.js";
import {
  checkEnvironment,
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

/** The judge's model, which is the model the environment check has just found offered, or null when the judge is off. */
function judgeModelOf(enabled: boolean) {
  return enabled ? (judgeCandidates()[0] ?? null) : null;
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

  const judgeModel = judgeModelOf(options.judge);
  const requests = selectedRequests(options.only);
  const codexVersion = environment.match({ ok: (value) => value.version, err: () => "" });

  console.log(
    `Modelo ${DEFAULT_EVAL_MODEL}; Codex ${codexVersion}; juiz ${judgeModel ?? "não usado"}`,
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
      codexVersion,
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
  const capture = await captureCodexSurface(
    new ModelInput().instructions(),
    DEFAULT_EVAL_MODEL,
    REFERENCE_REQUESTS[0]?.id ?? "",
  );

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
