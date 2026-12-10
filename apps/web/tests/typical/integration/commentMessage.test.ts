import { describe, expect, it } from "vitest";
import {
  ScriptedAssistantRuntime,
  type AssistantRunRequest,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { DiscoveryView, viewDtoOf } from "../../../src/shared/modules/discovery/discovery.js";
import { ANA_ID, contextFor, makeSendUseCase } from "../../support/assistantWorld.js";
import { escolaIds, turnInputOf, worldWithEscola } from "../../support/contextWorld.js";

// «Enviar ao assistente» sends one comment on its own (story 30a). The comment is the message: the
// sent context carries it once, and the request line says only that no question came with it.

/** The request line of a comment message: the person asked nothing beyond the comment. */
const COMMENT_REQUEST_LINE = "(comentário enviado sem pedido à parte)";

describe("a comment message carries its comment once", () => {
  it("reads the comment in the sent context, and its request line says it has no question", async () => {
    const world = worldWithEscola();
    const { loteId } = await escolaIds(world);
    const turns: AssistantRunRequest[] = [];

    world.customRuntime = new ScriptedAssistantRuntime(async (request) => {
      turns.push(request);

      return {
        outcome: "completed",
        reply: "Feito.",
        modelMessages: [{ role: "assistant", content: "Feito." }],
      };
    });

    const sent = await makeSendUseCase(world, world.customRuntime).execute(contextFor(world), {
      comment: { loteIds: [loteId], text: "Compara estes dois" },
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    expect(sent.isOk).toBe(true);

    const turn = turnInputOf(turns[0]);

    expect(turn.split("Compara estes dois")).toHaveLength(2);
    expect(turn.endsWith(`\n\nPedido do utilizador:\n${COMMENT_REQUEST_LINE}`)).toBe(true);

    const history = await world.store.conversations().history(world.company.id, ANA_ID);

    expect(history.messages[0]).toMatchObject({ kind: "comment", text: "Compara estes dois" });
  });
});
