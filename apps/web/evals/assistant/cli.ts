import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ModelInput } from "../../src/pages/discovery/modules/assistant/assistant.js";
import { captureOpenCodeSurface, CAPTURE_PATH, writeCapture } from "./harness/opencodeCapture.js";
import { DEFAULT_EVAL_MODEL } from "./harness/opencodeHarness.js";
import { currentFingerprint, datasetHashOf } from "./fingerprint.js";
import { REFERENCE_REQUESTS, type ReferenceRequest } from "./requests/referenceRequests.js";
import { currentExpectation, gateProblems, renderMarkdown, reportOf } from "./report/report.js";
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
  "  bun run eval:assistant:check",
].join("\n");

type RunOptions = {
  readonly only: readonly string[] | null;
  readonly judge: boolean;
  readonly record: boolean;
};

function optionsOf(args: readonly string[]): RunOptions | null {
  const valueOf = (flag: string) => {
    const index = args.indexOf(flag);

    return index === -1 ? undefined : args[index + 1];
  };

  const only = valueOf("--only");

  if (args.includes("--model")) return null;

  if (args.includes("--only") && (only === undefined || only.startsWith("--"))) return null;

  if (args.includes("--record") && args.includes("--only")) return null;

  return {
    only: only === undefined ? null : only.split(",").map((id) => id.trim()),
    judge: !args.includes("--no-judge"),
    record: args.includes("--record"),
  };
}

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

async function checkCommand() {
  const reportText = existsSync(REPORT_JSON) ? readFileSync(REPORT_JSON, "utf8") : null;
  const problems = gateProblems(reportText, await currentExpectation());

  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);

    return 1;
  }

  console.log(
    "O relatório comprometido da avaliação do assistente passa e corresponde ao fingerprint atual.",
  );

  return 0;
}

async function captureCommand() {
  const capture = await captureOpenCodeSurface(new ModelInput().instructions(), DEFAULT_EVAL_MODEL);

  writeCapture(capture);
  console.log(`Captura escrita em ${CAPTURE_PATH}.`);

  return 0;
}

export function commandOf(args: readonly string[]) {
  const [first] = args;

  return first === undefined || first.startsWith("--")
    ? { command: "run", rest: args }
    : { command: first, rest: args.slice(1) };
}

export async function main(args: readonly string[]) {
  const { command, rest } = commandOf(args);

  if (command === "capture") return captureCommand();

  if (command === "check") return checkCommand();

  if (command === "run") return runCommand(rest);

  console.error(USAGE);

  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(await main(process.argv.slice(2)));
}
