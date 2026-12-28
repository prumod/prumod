// The fingerprint of the assistant's inputs as the evaluation sees them (design «Assistant evaluation»,
// Reports and gate): `ModelInput.fingerprint` over the evaluation world's starting view and company,
// the tool definitions, the layout of a sample turn (with and without sent context, and as a comment-only
// turn), and the harness: Codex's own system text and tool list (from the committed capture), the tool
// list the Prumod MCP server returns on tools/list (read live, by starting the server), and the harness
// settings (version, flags, disabled features, the way the instructions are delivered, and the statement
// of what the fingerprint does not cover: `FINGERPRINT_COVERAGE`). CI calls this with no model; a change
// to anything it covers changes it.
import {
  COMMENT_REQUEST_LINE,
  ModelInput,
  renderSentContext,
  type ContextItemView,
} from "../../src/pages/discovery/modules/assistant/assistant.js";
import { DEFAULT_EVAL_MODEL } from "./harness/codexHarness.js";
import { REFERENCE_REQUESTS } from "./requests/referenceRequests.js";
import { harnessOf } from "./runner/evaluation.js";
import {
  createEvaluationWorld,
  EVALUATION_DATA,
  guardFor,
  startingViewOf,
} from "./world/evaluationWorld.js";

/**
 * The sample's sent context: one item for each branch of the renderer (`renderSentContext`), so that
 * a change to any branch changes the hash. The first comment's text holds the end marker, so the
 * neutralising of markers is hashed too.
 */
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

/** What the fingerprint can vary: the sent-context renderer, the request line of a comment-only turn, and the harness. */
export type FingerprintOptions = {
  readonly render?: (views: readonly ContextItemView[]) => string;
  readonly commentRequestLine?: string;
  readonly harness?: Awaited<ReturnType<typeof harnessOf>>;
};

/**
 * The model fingerprint: what the model reads, hashed (see `ModelInput.fingerprint`). The default
 * renderer is the real one, and the default request line is the send path's; a test passes others.
 */
export async function currentFingerprint({
  render = renderSentContext,
  commentRequestLine = COMMENT_REQUEST_LINE,
  harness,
}: FingerprintOptions = {}) {
  const world = createEvaluationWorld();
  const start = await startingViewOf(world, {});

  return new ModelInput().fingerprint({
    modelId: DEFAULT_EVAL_MODEL,
    company: world.company,
    now: world.now,
    view: start.view.search,
    currentList: start.currentList,
    definitions: guardFor(world, start, "confirm").definitions(),
    sentContext: render(SAMPLE_CONTEXT_VIEWS),
    commentRequestLine,
    harness: harness ?? (await harnessOf(REFERENCE_REQUESTS[0]?.id ?? "")),
  });
}

/** SHA-256 of a text, in hexadecimal. */
export async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The reference set's hash: the requests, and the world they run on (its concursos, lotes and radius, which
 * the tools return). A changed request or a changed fixture makes the committed report describe other inputs.
 */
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
