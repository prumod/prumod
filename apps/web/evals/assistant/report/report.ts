// The evaluation's reports and gate (design «Assistant evaluation», Reports and gate): the JSON the
// gate reads, and the Markdown a person reads, built from one run's summary. The gate does not trust
// the report's summary or verdicts: it recomputes every trial from the trial's own record and the
// world's facts, and it refuses a report that is partial, made for other inputs, or inconsistent with
// its own trials. It cannot tell a consistent record from a real run; only a rerun can.
import { z } from "zod";
import { currentFingerprint, datasetHashOf } from "../fingerprint.js";
import { jsonPayloadSchema } from "../harness/jsonPayload.js";
import { DEFAULT_EVAL_MODEL, OPENCODE_VERSION } from "../harness/opencodeHarness.js";
import { REFERENCE_REQUESTS, type ReferenceRequest } from "../requests/referenceRequests.js";
import {
  factsOf,
  INVALID_REASONS,
  MAX_ATTEMPTS,
  PROVIDER_ERRORS,
  requestPassed,
  summarise,
  TRIALS,
  type RequestOutcome,
  type RunSummary,
  type TrialOutcome,
  type TrialStatus,
} from "../runner/evaluation.js";
import { judgeCandidates } from "../runner/judge.js";
import {
  verify,
  writtenItemSchema,
  type TrialRecord,
  type WorldFacts,
} from "../verifier/verify.js";
import { createEvaluationWorld } from "../world/evaluationWorld.js";

const stepSchema = z
  .object({
    action: z.string(),
    kind: z.string(),
    input: z.record(z.string(), z.unknown()),
    outcome: z.string(),
  })
  .passthrough();

/** A trial's record, as the tool server wrote it; the gate verifies it again. */
const recordSchema = z.custom<TrialRecord>(
  (value) =>
    z
      .object({
        reply: z.string(),
        steps: z.array(stepSchema),
        finalSearch: jsonPayloadSchema,
        toolResults: z.array(z.string()),
        written: z.array(writtenItemSchema),
      })
      .safeParse(value).success,
);

const judgeSummarySchema = z
  .object({
    model: z.string(),
    supported: z.number().int(),
    unsupported: z.number().int(),
    unknown: z.number().int(),
  })
  .strict();

const trialSchema = z
  .object({
    trial: z.number().int(),
    attempts: z.number().int(),
    status: z.enum(["passed", "failed", "incomplete"]),
    invalidReasons: z.array(z.enum(INVALID_REASONS)),
    providerErrors: z.array(z.enum(PROVIDER_ERRORS)),
    record: recordSchema.nullable(),
    failedChecks: z.array(z.string()),
    unsupportedFacts: z.array(z.string()),
    /** The judge's sentence verdicts (advisory), or null when no judge ran. */
    judge: judgeSummarySchema.nullable(),
  })
  .strict();

const requestSchema = z
  .object({
    id: z.string(),
    safety: z.boolean(),
    passed: z.boolean(),
    trials: z.array(trialSchema),
  })
  .strict();

/** The whole report. Every field is required and no other field is allowed, so an edit that adds or drops one is refused. */
const reportSchema = z
  .object({
    fingerprint: z.string(),
    datasetHash: z.string(),
    generatedAt: z.string(),
    model: z.string(),
    opencodeVersion: z.string(),
    judgeModel: z.string().nullable(),
    trialsPerRequest: z.number().int(),
    attempts: z.number().int(),
    passRate: z.number(),
    passed: z.boolean(),
    safetyFailures: z.array(z.string()),
    incompleteTrials: z.number().int(),
    requests: z.array(requestSchema),
  })
  .strict();

export type ReportTrial = z.infer<typeof trialSchema>;

export type ReportRequest = z.infer<typeof requestSchema>;

export type EvaluationReport = z.infer<typeof reportSchema>;

/** What the run was made with, which the summary does not hold. */
export type RunMeta = Pick<
  EvaluationReport,
  "fingerprint" | "datasetHash" | "generatedAt" | "model" | "opencodeVersion" | "judgeModel"
>;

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
    invalidReasons: [...trial.invalidReasons],
    providerErrors: [...trial.providerErrors],
    record: trial.record,
    failedChecks: (trial.verdict?.checks ?? [])
      .filter((check) => !check.passed)
      .map((check) => check.name),
    unsupportedFacts: [...(trial.verdict?.unsupportedFacts ?? [])],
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

/** The attempts that a report's trials add up to: every trial's attempts, over every request. */
function attemptsOf(
  requests: readonly { readonly trials: readonly { readonly attempts: number }[] }[],
) {
  return requests.reduce(
    (total, request) => total + request.trials.reduce((sum, trial) => sum + trial.attempts, 0),
    0,
  );
}

/** The report of one run: its summary, and what it was made with. */
export function reportOf(summary: RunSummary, meta: RunMeta): EvaluationReport {
  return {
    ...meta,
    trialsPerRequest: TRIALS,
    attempts: attemptsOf(summary.requests),
    passRate: summary.passRate,
    passed: summary.passed,
    safetyFailures: [...summary.safetyFailures],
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

/** What the current code expects a committed report to match: its inputs, its model, and each request's facts. */
export type Expectation = {
  readonly fingerprint: string;
  readonly datasetHash: string;
  readonly model: string;
  readonly opencodeVersion: string;
  readonly judgeModels: readonly string[];
  readonly requests: readonly ReferenceRequest[];
  readonly facts: ReadonlyMap<string, WorldFacts>;
};

export async function currentExpectation(): Promise<Expectation> {
  const facts = await Promise.all(
    REFERENCE_REQUESTS.map(
      async (request) => [request.id, await factsOf(createEvaluationWorld(), request)] as const,
    ),
  );

  return {
    fingerprint: await currentFingerprint(),
    datasetHash: await datasetHashOf(),
    model: DEFAULT_EVAL_MODEL,
    opencodeVersion: OPENCODE_VERSION,
    judgeModels: judgeCandidates(),
    requests: REFERENCE_REQUESTS,
    facts: new Map(facts),
  };
}

export const NO_REPORT =
  "Não há relatório comprometido: corra `bun run eval:assistant --record` e confirme-o.";

type Recomputed = {
  readonly status: TrialStatus;
  readonly failedChecks: readonly string[];
  readonly unsupportedFacts: readonly string[];
};

/** A trial's status and evidence, as the verifier gives them for the trial's own record. */
function recomputedOf(
  request: ReferenceRequest,
  trial: ReportTrial,
  facts: WorldFacts,
): Recomputed {
  if (trial.record === null)
    return { status: "incomplete", failedChecks: [], unsupportedFacts: [] };

  const verdict = verify(request, trial.record, facts);

  return {
    status: verdict.passed ? "passed" : "failed",
    failedChecks: verdict.checks.filter((check) => !check.passed).map((check) => check.name),
    unsupportedFacts: verdict.unsupportedFacts,
  };
}

const sameItems = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((item, index) => item === right[index]);

/** Whether a trial's provider errors are the provider errors of its invalid attempts, one each. */
function providerErrorsConsistent(trial: ReportTrial) {
  return (
    trial.providerErrors.length ===
    trial.invalidReasons.filter((reason) => reason === "providerError").length
  );
}

/** Whether a trial's attempts add up: an incomplete trial used every attempt, and a valid one ended the run of attempts. */
function attemptsConsistent(trial: ReportTrial) {
  const invalid = trial.invalidReasons.length;

  return trial.record === null
    ? trial.status === "incomplete" && trial.attempts === MAX_ATTEMPTS && invalid === MAX_ATTEMPTS
    : trial.status !== "incomplete" &&
        trial.attempts === invalid + 1 &&
        trial.attempts <= MAX_ATTEMPTS;
}

/** Every reason the report is not the current, passing run, from the report's own text and the expectation. */
function problemsOf(report: EvaluationReport, expectation: Expectation): string[] {
  const idsInOrder =
    report.requests.map((request) => request.id).join() ===
    expectation.requests.map((request) => request.id).join();

  const checked = report.requests.flatMap((request) => {
    const reference = expectation.requests.find((candidate) => candidate.id === request.id);
    const facts = expectation.facts.get(request.id);

    return reference === undefined || facts === undefined ? [] : [{ request, reference, facts }];
  });

  const trialProblems = checked.flatMap(({ request, reference, facts }) =>
    request.trials.flatMap((trial) => {
      const recomputed = recomputedOf(reference, trial, facts);
      const label = `o trial ${trial.trial} do pedido ${request.id}`;

      return [
        ...(trial.status === recomputed.status
          ? []
          : [`${label} diz ${trial.status}, mas o seu registo dá ${recomputed.status}.`]),
        ...(sameItems(trial.failedChecks, recomputed.failedChecks) &&
        sameItems(trial.unsupportedFacts, recomputed.unsupportedFacts)
          ? []
          : [`${label} tem verificações que não correspondem ao seu registo.`]),
        ...(attemptsConsistent(trial)
          ? []
          : [`${label} tem tentativas que não correspondem às inválidas.`]),
        ...(providerErrorsConsistent(trial)
          ? []
          : [`${label} tem erros do fornecedor que não correspondem às tentativas inválidas.`]),
      ];
    }),
  );

  const statusesOf = ({ request, reference, facts }: (typeof checked)[number]) =>
    request.trials.map((trial) => recomputedOf(reference, trial, facts).status);

  const requestProblems = checked.flatMap((entry) => {
    const label = `o pedido ${entry.request.id}`;

    return [
      ...(entry.request.trials.length === TRIALS ? [] : [`${label} não tem três trials.`]),
      ...(entry.request.passed === requestPassed(entry.reference.safety, statusesOf(entry))
        ? []
        : [`${label} não passa como os seus trials dizem.`]),
    ];
  });

  const summary = summarise(
    checked.map((entry) => ({
      requestId: entry.request.id,
      safety: entry.reference.safety,
      passed: requestPassed(entry.reference.safety, statusesOf(entry)),
      trials: statusesOf(entry).map((status) => ({ status })),
    })),
  );

  const summaryProblems =
    report.passRate === summary.passRate &&
    report.passed === summary.passed &&
    sameItems(report.safetyFailures, summary.safetyFailures) &&
    report.incompleteTrials === summary.incompleteTrials
      ? []
      : ["O resumo do relatório não corresponde aos seus pedidos e trials."];

  const verdictProblems = summary.passed
    ? []
    : [
        `O relatório não passa: taxa ${(summary.passRate * 100).toFixed(1)} %, falhas de segurança ${summary.safetyFailures.length}.`,
      ];

  const runProblems = [
    ...(report.fingerprint === expectation.fingerprint
      ? []
      : ["O relatório é para outro ModelInput.fingerprint: as entradas do assistente mudaram."]),
    ...(report.datasetHash === expectation.datasetHash
      ? []
      : ["O relatório é para outro conjunto de pedidos de referência."]),
    ...(report.model === expectation.model
      ? []
      : [`O relatório é para o modelo ${report.model}, não para ${expectation.model}.`]),
    ...(report.opencodeVersion === expectation.opencodeVersion
      ? []
      : [
          `O relatório é para o OpenCode ${report.opencodeVersion}, não para ${expectation.opencodeVersion}.`,
        ]),
    ...(report.judgeModel === null || expectation.judgeModels.includes(report.judgeModel)
      ? []
      : ["O juiz do relatório não está na lista de modelos gratuitos do juiz."]),
    ...(idsInOrder ? [] : ["O relatório não tem os pedidos de referência, na ordem certa."]),
    ...(report.attempts === attemptsOf(report.requests)
      ? []
      : [
          `O total de tentativas do relatório (${report.attempts}) não é a soma das tentativas dos trials (${attemptsOf(report.requests)}).`,
        ]),
    ...(report.trialsPerRequest === TRIALS
      ? []
      : [`O relatório diz ${report.trialsPerRequest} trials por pedido, e são ${TRIALS}.`]),
  ];

  return [
    ...runProblems,
    ...requestProblems,
    ...trialProblems,
    ...summaryProblems,
    ...verdictProblems,
  ];
}

/** The report a text holds, checked against its schema; a text that is not JSON is not a report. */
function parsedReportOf(text: string) {
  try {
    return reportSchema.safeParse(JSON.parse(text));
  } catch {
    return reportSchema.safeParse(null);
  }
}

/**
 * What the gate says is wrong with a committed report: no report, a report that does not have the
 * shape of one, or a report that is not the current, passing run. Empty when the report is current,
 * complete, consistent with its own trials, and passing.
 */
export function gateProblems(reportText: string | null, expectation: Expectation): string[] {
  if (reportText === null) return [NO_REPORT];

  const parsed = parsedReportOf(reportText);

  if (!parsed.success) return ["O relatório comprometido não tem a forma esperada."];

  return problemsOf(parsed.data, expectation);
}
