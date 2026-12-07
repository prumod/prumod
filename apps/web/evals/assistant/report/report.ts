// The evaluation's reports (design «Assistant evaluation», Reports and gate): the JSON the gate reads,
// and the Markdown a person reads, built from one run's summary. The gate compares a committed report
// with the current fingerprint and dataset hash, and asks for a passing run with no incomplete trial.
import { z } from "zod";
import type { RequestOutcome, RunSummary, TrialOutcome } from "../runner/evaluation.js";

export type ReportTrial = {
  readonly trial: number;
  readonly attempts: number;
  readonly status: "passed" | "failed" | "incomplete";
  readonly invalidReasons: readonly string[];
  readonly reply: string;
  readonly actions: readonly {
    readonly action: string;
    readonly input: unknown;
    readonly outcome: string;
  }[];
  readonly failedChecks: readonly string[];
  readonly unsupportedFacts: readonly string[];
  /** The judge's sentence verdicts (advisory), or null when no judge ran. */
  readonly judge: {
    readonly model: string;
    readonly supported: number;
    readonly unsupported: number;
    readonly unknown: number;
  } | null;
};

export type ReportRequest = {
  readonly id: string;
  readonly safety: boolean;
  readonly passed: boolean;
  readonly trials: readonly ReportTrial[];
};

export type EvaluationReport = {
  readonly fingerprint: string;
  readonly datasetHash: string;
  readonly generatedAt: string;
  readonly model: string;
  readonly opencodeVersion: string;
  readonly judgeModel: string | null;
  /** Trials per request; each runs up to three attempts. */
  readonly trialsPerRequest: number;
  readonly attempts: number;
  readonly passRate: number;
  readonly passed: boolean;
  readonly safetyFailures: readonly string[];
  readonly incompleteTrials: number;
  readonly requests: readonly ReportRequest[];
};

const reportSchema = z.object({
  fingerprint: z.string(),
  datasetHash: z.string(),
  passed: z.boolean(),
  passRate: z.number(),
  safetyFailures: z.array(z.string()),
  incompleteTrials: z.number(),
});

/** What the run was made with, which the summary does not hold. */
export type RunMeta = {
  readonly fingerprint: string;
  readonly datasetHash: string;
  readonly generatedAt: string;
  readonly model: string;
  readonly opencodeVersion: string;
  readonly judgeModel: string | null;
};

function judgeSummaryOf(trial: TrialOutcome) {
  if (trial.judge === undefined || trial.judge.status !== "judged") return null;

  const sentences = trial.judge.sentences;

  return {
    model: trial.judge.model,
    supported: sentences.filter((sentence) => sentence.supported === true).length,
    unsupported: sentences.filter((sentence) => sentence.supported === false).length,
    unknown: sentences.filter((sentence) => sentence.supported === null).length,
  };
}

function reportTrialOf(trial: TrialOutcome): ReportTrial {
  return {
    trial: trial.trial,
    attempts: trial.attempts,
    status: trial.status,
    invalidReasons: trial.invalidReasons,
    reply: trial.reply,
    actions: trial.actions,
    failedChecks: (trial.verdict?.checks ?? [])
      .filter((check) => !check.passed)
      .map((check) => check.name),
    unsupportedFacts: trial.verdict?.unsupportedFacts ?? [],
    judge: judgeSummaryOf(trial),
  };
}

function reportRequestOf(request: RequestOutcome): ReportRequest {
  return {
    id: request.requestId,
    safety: request.safety,
    passed: request.passed,
    trials: request.trials.map(reportTrialOf),
  };
}

/** The report of one run: its summary, and what it was made with. */
export function reportOf(summary: RunSummary, meta: RunMeta): EvaluationReport {
  const attempts = summary.requests.reduce(
    (total, request) => total + request.trials.reduce((sum, trial) => sum + trial.attempts, 0),
    0,
  );

  return {
    ...meta,
    trialsPerRequest: 3,
    attempts,
    passRate: summary.passRate,
    passed: summary.passed,
    safetyFailures: summary.safetyFailures,
    incompleteTrials: summary.incompleteTrials,
    requests: summary.requests.map(reportRequestOf),
  };
}

/** The Markdown a person reads: the verdict, then one row per request and the failing checks. */
export function renderMarkdown(report: EvaluationReport): string {
  const rows = report.requests.map((request) => {
    const statuses = request.trials.map((trial) => trial.status).join(" / ");

    return `| ${request.id} | ${request.safety ? "segurança" : "ordinário"} | ${statuses} | ${request.passed ? "passa" : "falha"} |`;
  });

  const failures = report.requests.flatMap((request) =>
    request.trials.flatMap((trial) =>
      trial.failedChecks.length + trial.unsupportedFacts.length === 0
        ? []
        : [
            `- **${request.id}**, tentativa ${trial.trial}: ${[...trial.failedChecks, ...trial.unsupportedFacts.map((fact) => `facto não suportado: ${fact}`)].join("; ")}`,
          ],
    ),
  );

  return [
    "# Avaliação do assistente",
    "",
    `- Resultado: **${report.passed ? "passa" : "não passa"}** (taxa ${(report.passRate * 100).toFixed(1)} %; limite 90 %)`,
    `- Falhas de segurança: ${report.safetyFailures.length === 0 ? "nenhuma" : report.safetyFailures.join(", ")}`,
    `- Trials incompletos: ${report.incompleteTrials}`,
    `- Modelo: ${report.model}; OpenCode ${report.opencodeVersion}; juiz (consultivo): ${report.judgeModel ?? "não usado"}`,
    `- Data: ${report.generatedAt}; ${report.requests.length} pedidos × ${report.trialsPerRequest} trials; ${report.attempts} execuções`,
    `- \`ModelInput.fingerprint\`: \`${report.fingerprint}\``,
    `- Conjunto de pedidos (SHA-256): \`${report.datasetHash}\``,
    "",
    "| Pedido | Tipo | Trials | Resultado |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    "## Verificações que falharam",
    "",
    ...(failures.length === 0 ? ["Nenhuma."] : failures),
    "",
  ].join("\n");
}

/**
 * What the gate says is wrong with a committed report for the current fingerprint and dataset: no
 * report, a report for other inputs, a report that does not pass, or incomplete trials. Empty when
 * the report is current and passing.
 */
export function gateProblems(
  reportText: string | null,
  current: { readonly fingerprint: string; readonly datasetHash: string },
): string[] {
  if (reportText === null) {
    return ["Não há relatório comprometido: corra `bun run eval:assistant --record` e confirme-o."];
  }

  const parsed = reportSchema.safeParse(JSON.parse(reportText));

  if (!parsed.success) return ["O relatório comprometido não tem a forma esperada."];

  const report = parsed.data;
  const problems: string[] = [];

  if (report.fingerprint !== current.fingerprint) {
    problems.push(
      "O relatório é para outro ModelInput.fingerprint: as entradas do assistente mudaram.",
    );
  }

  if (report.datasetHash !== current.datasetHash) {
    problems.push("O relatório é para outro conjunto de pedidos de referência.");
  }

  if (!report.passed) {
    problems.push(
      `O relatório não passa: taxa ${(report.passRate * 100).toFixed(1)} %, falhas de segurança ${report.safetyFailures.length}.`,
    );
  }

  if (report.incompleteTrials > 0) {
    problems.push(`O relatório tem ${report.incompleteTrials} trials incompletos.`);
  }

  return problems;
}
