// The fingerprint of the assistant's inputs as the evaluation sees them (design «Assistant evaluation»,
// Reports and gate): `ModelInput.fingerprint` over the evaluation world's starting view and company,
// the tool definitions, and the harness (OpenCode's own system text and tool list, from the committed
// capture). CI calls this with no model; a change to anything that reaches the model changes it.
import { ModelInput } from "../../src/pages/discovery/modules/assistant/assistant.js";
import { DEFAULT_EVAL_MODEL } from "./harness/opencodeHarness.js";
import { REFERENCE_REQUESTS } from "./requests/referenceRequests.js";
import { harnessOfCapture } from "./runner/evaluation.js";
import { createEvaluationWorld, guardFor, startingViewOf } from "./world/evaluationWorld.js";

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
    harness: harnessOfCapture(),
  });
}

/** SHA-256 of a text, in hexadecimal. */
export async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The reference set's hash: a changed request makes the committed report describe other requests. */
export function datasetHashOf() {
  return sha256(JSON.stringify(REFERENCE_REQUESTS));
}
