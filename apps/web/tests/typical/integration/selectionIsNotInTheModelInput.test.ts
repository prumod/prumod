import { describe, expect, it } from "vitest";
import { PlaceCatalogue } from "@prumod/shared/places";
import { ScriptedAssistantRuntime } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DiscoveryView,
  defaultSearch,
  viewDtoOf,
} from "../../../src/shared/modules/discovery/discovery.js";
import { contextFor, ensureSeeded, makeSendUseCase } from "../../support/assistantWorld.js";
import { escolaIds, worldWithEscola } from "../../support/contextWorld.js";

// Risk gate S3 (review fix A, finding 4): what the person selected in the browser is not model
// input (decision #279-1, PRD story «selecionar não conta»). The test compares the whole input of
// requests that differ only in the selection, over the same listing. The selected lote's id is in
// the listing whether it is selected or not (the listing names every lote it shows by its
// catalogue id), so the inputs are compared with that id as it is; any difference between them is
// the selection leaking, wherever it is written: the view, a listing title, a marker or an id.

const LEIRIA = PlaceCatalogue.caop2025().findDistrito("Leiria");

/** The input of the model's first call: the instructions and every message, tool results too. */
async function inputWith(selection: { loteIds: boolean; placeIds: boolean }) {
  const world = worldWithEscola();
  const { concursoId, loteId } = await escolaIds(world);

  await ensureSeeded(world);

  const runtime = new ScriptedAssistantRuntime();

  const sent = await makeSendUseCase(world, runtime).execute(contextFor(world), {
    text: "bom dia",
    view: viewDtoOf(
      DiscoveryView.of(defaultSearch, {
        loteIds: selection.loteIds ? [loteId] : [],
        placeIds: selection.placeIds && LEIRIA !== undefined ? [LEIRIA.id] : [],
      }),
    ),
    position: 1,
  });

  const call = runtime.calls.at(0);

  if (!sent.isOk || call === undefined) throw new Error("The request must reach the model.");

  return {
    selected: sent.value.view.selection,
    // Each world makes its own ids; they are named by their role so that two worlds' inputs compare.
    input: [call.instructions, ...call.messages.map((message) => JSON.stringify(message))]
      .join("\n")
      .replaceAll(loteId, "<loteId>")
      .replaceAll(concursoId, "<concursoId>"),
    loteId,
  };
}

describe("the model input of requests that differ only in the selection", () => {
  it("is the same whole input, with the selected lote's ordinary catalogue id in the listing either way", async () => {
    const none = await inputWith({ loteIds: false, placeIds: false });
    const lote = await inputWith({ loteIds: true, placeIds: false });
    const both = await inputWith({ loteIds: true, placeIds: true });

    // The selections did reach the request, so the comparison means something.
    expect(none.selected).toEqual({ loteIds: [], placeIds: [] });
    expect(lote.selected.loteIds).toEqual([lote.loteId]);
    expect(both.selected.placeIds).toEqual(LEIRIA === undefined ? [] : [LEIRIA.id]);

    // The listing names the lote by its catalogue id selected or not: that id is legitimate.
    expect(none.input).toContain("<loteId>");

    // result verification
    expect(lote.input).toBe(none.input);
    expect(both.input).toBe(none.input);
  });

  it("holds no explicit selection field, and none of the selected ids outside the listing", async () => {
    const both = await inputWith({ loteIds: true, placeIds: true });

    // result verification
    expect(both.input).not.toMatch(/"selection"|lotesSelecionados|locaisSelecionados/);

    for (const id of LEIRIA === undefined ? [] : [LEIRIA.id]) {
      expect(both.input).not.toContain(`"${id}"`);
    }
  });
});
