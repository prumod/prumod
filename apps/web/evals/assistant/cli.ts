// The evaluation's command line (`bun run eval:assistant`, `bun run eval:assistant:capture`).
//   eval:assistant [--model <id>] [--only <id,id>] [--no-judge] [--record]
//     Runs the reference requests through OpenCode, verifies them, prints the verdict, and with
//     --record writes reports/assistant-evaluation.{json,md}. Exits 0 only when the run passes.
//   eval:assistant:capture
//     Captures what OpenCode adds to a request, with no model call, into harness/opencode-capture.json.
// Calls a free model: it spends the free quota of OpenCode. CI never runs it; the gate reads the report.
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { z } from "zod";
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

const REPORTS_DIRECTORY = join(import.meta.dirname, "reports");
const REPORT_JSON = join(REPORTS_DIRECTORY, "assistant-evaluation.json");
const REPORT_MARKDOWN = join(REPORTS_DIRECTORY, "assistant-evaluation.md");
const JUDGE_CONFIG = join(import.meta.dirname, "judge.json");

const USAGE = [
  "Uso:",
  "  bun run eval:assistant [--model <id>] [--only <id,id>] [--no-judge] [--record]",
  "  bun run eval:assistant:capture",
].join("\n");

const judgeConfigSchema = z.object({
  model: z.string(),
  fallbacks: z.array(z.string()),
});

type RunOptions = {
  readonly model: string;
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
  const model = valueOf("--model") ?? DEFAULT_EVAL_MODEL;

  if (args.includes("--only") && (only === undefined || only.startsWith("--"))) return null;

  return {
    model,
    only: only === undefined ? null : only.split(",").map((id) => id.trim()),
    judge: !args.includes("--no-judge"),
    record: args.includes("--record"),
  };
}

/** The first free judge that OpenCode offers now, or null when none is offered. */
async function judgeModelOf(enabled: boolean) {
  if (!enabled) return null;

  const config = judgeConfigSchema.parse(JSON.parse(readFileSync(JUDGE_CONFIG, "utf8")));
  const listed = await listedModels();

  return [config.model, ...config.fallbacks].find((model) => listed.includes(model)) ?? null;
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

  // The fingerprint describes the default model only, so a report of another model would pass the gate.
  if (options.record && options.model !== DEFAULT_EVAL_MODEL) {
    console.error(
      `--record só grava o relatório do modelo ${DEFAULT_EVAL_MODEL}, cuja impressão digital o portão verifica.`,
    );

    return 2;
  }

  const environment = await checkEnvironment(options.model);

  if (!environment.isOk) {
    console.error(environment.match({ ok: () => "", err: (error) => error.message }));

    return 2;
  }

  const judgeModel = await judgeModelOf(options.judge);
  const requests = selectedRequests(options.only);

  console.log(
    `Modelo ${options.model}; OpenCode ${environment.match({ ok: (value) => value.version, err: () => "" })}; juiz ${judgeModel ?? "não usado"}`,
  );

  const summary = await runRequests(requests, {
    model: options.model,
    judgeModel,
    onRequest: progressOf,
  });

  console.log(
    `Taxa ${(summary.passRate * 100).toFixed(1)} %; falhas de segurança: ${summary.safetyFailures.length}; trials incompletos: ${summary.incompleteTrials}; resultado: ${summary.passed ? "passa" : "não passa"}`,
  );

  if (options.record) {
    const report = reportOf(summary, {
      fingerprint: await currentFingerprint(),
      datasetHash: await datasetHashOf(),
      generatedAt: new Date().toISOString(),
      model: options.model,
      opencodeVersion: environment.match({ ok: (value) => value.version, err: () => "" }),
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
