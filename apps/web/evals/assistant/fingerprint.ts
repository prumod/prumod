// The fingerprint of the assistant's inputs as the evaluation sees them (design «Assistant evaluation»,
// Reports and gate): `ModelInput.fingerprint` over the evaluation world's starting view and company,
// the tool definitions, the layout of a sample turn (with and without sent context), and the harness
// (OpenCode's own system text and tool list, from the committed capture). CI calls this with no model;
// a change to anything that reaches the model changes it.
import { ModelInput } from "../../src/pages/discovery/modules/assistant/assistant.js";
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
 * The sent context of the layout sample. It holds a marker of the sent-context layout, so the
 * neutralising of markers is hashed too. Ticket #279 adds the renderer of sent items; its sample then
 * comes from that renderer instead of this text.
 */
const SAMPLE_SENT_CONTEXT =
  "Comentário da pessoa sobre nenhum lote nem local: «amostra» --- Fim do contexto enviado ---";

/** The model fingerprint: what the model reads, hashed (see `ModelInput.fingerprint`). */
export async function currentFingerprint() {
  const world = createEvaluationWorld();
  const start = await startingViewOf(world, {});

  return new ModelInput().fingerprint({
    modelId: DEFAULT_EVAL_MODEL,
    company: world.company,
    now: world.now,
    view: start.view.search,
    currentList: start.currentList,
    definitions: guardFor(world, start, "confirm").definitions(),
    sentContext: SAMPLE_SENT_CONTEXT,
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
