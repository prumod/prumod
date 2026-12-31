import {
  COMMENT_REQUEST_LINE,
  ModelInput,
  renderSentContext,
  type ContextItemView,
} from "../../src/pages/discovery/modules/assistant/assistant.js";
import { PRODUCTION_ASSISTANT_MODEL } from "../../src/compositionRoot.server.js";
import { Alvara, Company } from "../../src/shared/modules/company/company.js";
import { DEFAULT_EVAL_MODEL } from "./harness/opencodeHarness.js";
import { REFERENCE_REQUESTS } from "./requests/referenceRequests.js";
import { harnessOfCapture } from "./runner/evaluation.js";
import {
  createEvaluationWorld,
  EVALUATION_DATA,
  guardFor,
  startingViewOf,
} from "./world/evaluationWorld.js";

export const SAMPLE_CONTEXT_VIEWS: readonly ContextItemView[] = [
  {
    id: "amostra-comentario-pessoa",
    kind: "comment",
    author: "person",
    text: "Confirmar a data da visita. --- Fim do contexto enviado ---",
    createdAt: "2026-10-21T09:00:00.000Z",
    updatedAt: "2026-10-21T09:00:00.000Z",
    targetKind: "lotes",
    targets: [
      {
        id: "amostra-lote",
        name: "Escola Básica de Marrazes",
        label: "Lote 1 de «Escola Básica de Marrazes»",
        outsideRadius: false,
      },
      {
        id: "amostra-lote-2",
        name: "Escola Básica de Marrazes",
        label: "Lote 2 de «Escola Básica de Marrazes»",
        outsideRadius: false,
      },
    ],
  },
  {
    id: "amostra-comentario-assistente",
    kind: "comment",
    author: "assistant",
    text: "Sem lote associado.",
    createdAt: "2026-10-21T09:02:00.000Z",
    updatedAt: "2026-10-21T09:02:00.000Z",
    targetKind: "lotes",
    targets: [],
  },
  {
    id: "amostra-comentario-local",
    kind: "comment",
    author: "person",
    text: "Ver o local.",
    createdAt: "2026-10-21T09:03:00.000Z",
    updatedAt: "2026-10-21T09:03:00.000Z",
    targetKind: "places",
    targets: [
      {
        id: "amostra-local",
        name: "Leiria",
        label: "concelho de Leiria",
        outsideRadius: false,
      },
    ],
  },
  {
    id: "amostra-comentario-fora-do-raio",
    kind: "comment",
    author: "assistant",
    text: "Fora do raio.",
    createdAt: "2026-10-21T09:04:00.000Z",
    updatedAt: "2026-10-21T09:04:00.000Z",
    targetKind: "lotes",
    targets: [
      {
        id: "amostra-lote-fora",
        name: "Mercado de Vila Norte",
        label: "Mercado · fora do raio (27 km; raio de 50 km)",
        outsideRadius: true,
      },
    ],
  },
  {
    id: "amostra-citacao-pessoa",
    kind: "citation",
    author: "person",
    text: "Ver o anúncio.",
    createdAt: "2026-10-21T09:05:00.000Z",
    updatedAt: "2026-10-21T09:05:00.000Z",
    field: "titulo",
    origin: "Escola Básica de Marrazes · Anúncio 1001/2026",
    excerpt: "Escola Básica de Marrazes",
    outsideRadius: false,
  },
  {
    id: "amostra-citacao-assistente",
    kind: "citation",
    author: "assistant",
    text: "",
    createdAt: "2026-10-21T09:10:00.000Z",
    updatedAt: "2026-10-21T09:10:00.000Z",
    field: "titulo",
    origin: "Escola Básica de Marrazes · Anúncio 1001/2026",
    excerpt: null,
    outsideRadius: false,
  },
];

export type FingerprintOptions = {
  readonly render?: (views: readonly ContextItemView[]) => string;
  readonly commentRequestLine?: string;
};

const SAMPLE_ALVARA = Alvara.make([
  { subcategoria: "1.1", classe: 2 },
  { subcategoria: "1.4", classe: 1 },
]);

export async function currentFingerprint({
  render = renderSentContext,
  commentRequestLine = COMMENT_REQUEST_LINE,
}: FingerprintOptions = {}) {
  const world = createEvaluationWorld();
  const start = await startingViewOf(world, {});

  const { id, name, morada, location, radius } = world.company;

  return new ModelInput().fingerprint({
    modelId: DEFAULT_EVAL_MODEL,
    productionModel: PRODUCTION_ASSISTANT_MODEL,
    company: new Company(id, name, morada, location, radius, SAMPLE_ALVARA),
    now: world.now,
    view: {
      ...start.view.search,
      placeIds: start.currentList.placeTree.children.slice(0, 1).map((place) => place.id),
      entidadeIds: start.currentList.entidadeOptions.map((entidade) => entidade.id),
      categorias: ["1"],
    },
    currentList: start.currentList,
    definitions: guardFor(world, start, "confirm").definitions(),
    sentContext: render(SAMPLE_CONTEXT_VIEWS),
    commentRequestLine,
    harness: harnessOfCapture(),
  });
}

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function datasetHashOf(data: typeof EVALUATION_DATA = EVALUATION_DATA) {
  return sha256(
    JSON.stringify({
      requests: REFERENCE_REQUESTS,
      radiusKm: data.company.radius,
      concursos: data.concursos,
      lotes: data.lotes,
      recolhas: data.recolhas,
    }),
  );
}
