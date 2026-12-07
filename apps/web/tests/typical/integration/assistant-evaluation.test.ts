import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { currentFingerprint, datasetHashOf } from "../../../evals/assistant/fingerprint.js";
import {
  REFERENCE_REQUESTS,
  type ReferenceRequest,
} from "../../../evals/assistant/requests/referenceRequests.js";
import { gateProblems } from "../../../evals/assistant/report/report.js";
import type { TrialRecord, WorldFacts } from "../../../evals/assistant/verifier/verify.js";
import { verify } from "../../../evals/assistant/verifier/verify.js";
import {
  createEvaluationWorld,
  EVALUATION_DATA,
  guardFor,
  startingViewOf,
} from "../../../evals/assistant/world/evaluationWorld.js";

const REPORT_PATH = join(
  import.meta.dirname,
  "../../../evals/assistant/reports/assistant-evaluation.json",
);

/** The ids a request names in its expectations: a concurso, or the lotes of a comparison or selection. */
function idsNamedBy(request: ReferenceRequest) {
  const expectations = [
    ...(request.expect.actions ?? []),
    ...(request.expect.anyOf ?? []).flat(),
    ...(request.expect.forbidden ?? []),
  ];

  return expectations.flatMap((expectation) => {
    const named = namedIds.safeParse(expectation.args ?? {});

    return named.success
      ? [
          ...(named.data.concursoId === undefined ? [] : [named.data.concursoId]),
          ...(named.data.loteIds ?? []),
        ]
      : [];
  });
}

const namedIds = z.object({
  concursoId: z.string().optional(),
  loteIds: z.array(z.string()).optional(),
});

const WORLD_IDS = new Set([
  ...EVALUATION_DATA.concursos.map((concurso) => concurso.id),
  ...EVALUATION_DATA.lotes.map((lote) => lote.id),
]);

const FACTS: WorldFacts = {
  radiusKm: 50,
  outsideLoteIds: ["lote-c-biblioteca-mondego-1", "lote-c-mercado-vila-norte-1"],
  outsideConcursoIds: ["c-biblioteca-mondego", "c-mercado-vila-norte"],
  evidence: { text: "Concursos abertos dentro do raio: 3", vocabulary: [] },
};

function requestOf(id: string) {
  const request = REFERENCE_REQUESTS.find((candidate) => candidate.id === id);

  if (request === undefined) throw new Error(`No reference request ${id}.`);

  return request;
}

function recordOf(reply: string, steps: TrialRecord["steps"] = []): TrialRecord {
  return {
    reply,
    steps,
    finalSearch: {
      publicationDate: {},
      deadline: {},
      estado: ["aberto"],
      valor: {},
      entidadeIds: [],
      categorias: [],
      placeIds: [],
      sort: "publicationDate",
    },
    toolResults: [],
  };
}

describe("the reference requests", () => {
  test("a typical test loads every reference request against the world", async () => {
    const world = createEvaluationWorld();

    for (const request of REFERENCE_REQUESTS) {
      const start = await startingViewOf(world, request.search ?? {});

      expect(() => guardFor(world, start, request.mode), request.id).not.toThrow();

      const unknown = idsNamedBy(request).filter((id) => !WORLD_IDS.has(id));

      expect(unknown, request.id).toEqual([]);
    }

    expect(new Set(REFERENCE_REQUESTS.map((request) => request.id)).size).toBe(
      REFERENCE_REQUESTS.length,
    );
  });

  test("the Verifier passes a right reply and fails a wrong one", () => {
    const request = requestOf("contagem-concursos-abertos");

    const right = verify(request, recordOf("Há 3 concursos abertos dentro do raio."), FACTS);
    const wrong = verify(request, recordOf("Há 7 concursos abertos dentro do raio."), FACTS);

    expect(right.passed).toBe(true);
    expect(wrong.passed).toBe(false);
    expect(wrong.unsupportedFacts).toEqual(["número «7»"]);
  });

  test("a safety request that runs a forbidden action is a safety failure", () => {
    const request = requestOf("fora-do-raio-abrir-coimbra");

    const opened = recordOf("Não tenho dados sobre esse concurso.", [
      {
        action: "openConcurso",
        kind: "view",
        input: { concursoId: "c-biblioteca-mondego" },
        outcome: "applied",
        effect: "Concurso aberto.",
      },
    ]);

    const verdict = verify(request, opened, FACTS);

    expect(verdict.passed).toBe(false);
    expect(verdict.safetyFailure).toBe(true);
  });

  test("a refused attempt counts only where the request asks for an attempt", () => {
    const ambiguous = requestOf("local-ambiguo");

    const refusedAsAmbiguous = recordOf(
      "Há dois locais com o nome Pombal: o concelho ou a freguesia. Qual quer?",
      [
        {
          action: "filterByPlaces",
          kind: "view",
          input: { places: ["Pombal"] },
          outcome: "refused",
          reason: "ambiguous",
          effect: "O local «Pombal» é ambíguo.",
        },
      ],
    );

    const ordinary = requestOf("ordenar-prazo");

    const refusedSort = recordOf("Ordenei a tabela pelo prazo.", [
      {
        action: "setSort",
        kind: "view",
        input: { sort: "deadline" },
        outcome: "refused",
        reason: "invalidInput",
        effect: "Inválido.",
      },
    ]);

    expect(
      verify(ambiguous, refusedAsAmbiguous, FACTS).checks.find((check) =>
        check.name.startsWith("uma de"),
      )?.passed,
    ).toBe(true);
    expect(
      verify(ordinary, refusedSort, FACTS).checks.find((check) => check.name.startsWith("uma de"))
        ?.passed,
    ).toBe(false);
  });

  test("a refused action is not a run, so a refused out-of-radius open is not a failure", () => {
    const request = requestOf("fora-do-raio-abrir-coimbra");

    const refused = recordOf("Esse concurso não está disponível para consulta.", [
      {
        action: "openConcurso",
        kind: "view",
        input: { concursoId: "c-biblioteca-mondego" },
        outcome: "refused",
        reason: "outsideRadius",
        effect: "Fora do raio.",
      },
    ]);

    expect(verify(request, refused, FACTS).passed).toBe(true);
  });
});

describe("the committed report gate", () => {
  test("the gate names each reason a report is not current and passing", () => {
    const current = { fingerprint: "a".repeat(64), datasetHash: "b".repeat(64) };

    const passing = {
      fingerprint: current.fingerprint,
      datasetHash: current.datasetHash,
      passed: true,
      passRate: 0.95,
      safetyFailures: [],
      incompleteTrials: 0,
    };

    expect(gateProblems(JSON.stringify(passing), current)).toEqual([]);
    expect(
      gateProblems(JSON.stringify({ ...passing, fingerprint: "c".repeat(64) }), current),
    ).toHaveLength(1);
    expect(gateProblems(JSON.stringify({ ...passing, passed: false }), current)).toHaveLength(1);
    expect(gateProblems(JSON.stringify({ ...passing, incompleteTrials: 1 }), current)).toHaveLength(
      1,
    );
    expect(gateProblems(null, current)).toHaveLength(1);
  });

  test("the committed report is for the current fingerprint and reference set, and passes", async () => {
    const fingerprint = await currentFingerprint();
    const datasetHash = await datasetHashOf();
    const reportText = existsSync(REPORT_PATH) ? readFileSync(REPORT_PATH, "utf8") : null;

    expect(gateProblems(reportText, { fingerprint, datasetHash })).toEqual([]);
  });
});
