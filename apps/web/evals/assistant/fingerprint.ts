// The fingerprint of the assistant's inputs as the evaluation sees them (design «Assistant evaluation»,
// Reports and gate): `ModelInput.fingerprint` over the evaluation world's starting view and company,
// the tool definitions, the layout of a sample turn (with and without sent context), and the harness
// (OpenCode's own system text and tool list, from the committed capture). CI calls this with no model;
// a change to anything that reaches the model changes it.
import {
  ModelInput,
  renderSentContext,
  type ContextItemView,
} from "../../src/pages/discovery/modules/assistant/assistant.js";
import { DEFAULT_EVAL_MODEL } from "./harness/opencodeHarness.js";
import { REFERENCE_REQUESTS } from "./requests/referenceRequests.js";
import { harnessOfCapture } from "./runner/evaluation.js";
import {
  createEvaluationWorld,
  EVALUATION_DATA,
  guardFor,
  startingViewOf,
} from "./world/evaluationWorld.js";

/**
 * The items of the layout sample's sent context: one comment, whose text holds the end marker so the
 * neutralising of markers is hashed too, and one citation. The renderer of sent items turns them into
 * the text the send path sends (`renderSentContext`), so a change to that renderer changes the hash.
 */
const SAMPLE_CONTEXT_VIEWS: readonly ContextItemView[] = [
  {
    id: "amostra-comentario",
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
    ],
  },
  {
    id: "amostra-citacao",
    kind: "citation",
    author: "assistant",
    text: "",
    createdAt: "2026-10-21T09:05:00.000Z",
    updatedAt: "2026-10-21T09:05:00.000Z",
    field: "titulo",
    origin: "Escola Básica de Marrazes · Anúncio 1001/2026",
    excerpt: "Escola Básica de Marrazes",
    outsideRadius: false,
  },
];

/**
 * The model fingerprint: what the model reads, hashed (see `ModelInput.fingerprint`). `render` turns the
 * sample's items into sent-context text; the default is the real renderer, and a test passes another.
 */
export async function currentFingerprint(
  render: (views: readonly ContextItemView[]) => string = renderSentContext,
) {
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
    harness: harnessOfCapture(),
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
