import { describe, expect, it } from "vitest";
import { PlaceCatalogue } from "@prumod/shared/places";
import { ScriptedAssistantRuntime } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DiscoveryView,
  defaultSearch,
  viewDtoOf,
} from "../../../src/shared/modules/discovery/discovery.js";
import { contextFor, ensureSeeded, buildSendUseCase } from "../../support/assistantWorld.js";
import { escolaIds, worldWithEscola } from "../../support/contextWorld.js";

const LEIRIA = PlaceCatalogue.caop2025().findDistrito("Leiria");

async function inputWith(selection: { loteIds: boolean; placeIds: boolean }) {
  const world = worldWithEscola();
  const { concursoId, loteId } = await escolaIds(world);

  await ensureSeeded(world);

  const runtime = new ScriptedAssistantRuntime();

  const sent = await buildSendUseCase(world, runtime).execute(contextFor(world), {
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

    expect(none.selected).toEqual({ loteIds: [], placeIds: [] });
    expect(lote.selected.loteIds).toEqual([lote.loteId]);
    expect(both.selected.placeIds).toEqual(LEIRIA === undefined ? [] : [LEIRIA.id]);

    expect(none.input).toContain("<loteId>");

    expect(lote.input).toBe(none.input);
    expect(both.input).toBe(none.input);
  });

  it("holds no explicit selection field, and none of the selected ids outside the listing", async () => {
    const both = await inputWith({ loteIds: true, placeIds: true });

    expect(both.input).not.toMatch(/"selection"|lotesSelecionados|locaisSelecionados/);

    for (const id of LEIRIA === undefined ? [] : [LEIRIA.id]) {
      expect(both.input).not.toContain(`"${id}"`);
    }
  });
});
