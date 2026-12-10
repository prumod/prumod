import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ContextItem,
  ScriptedAssistantRuntime,
  type AssistantRunRequest,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DiscoveryView,
  defaultSearch,
  viewDtoOf,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  ANA_ID,
  MemoryAssistantStore,
  contextFor,
  defaultCompany,
  ensureSeeded,
  makeListLotes,
  makeSendUseCase,
  type World,
} from "../../support/assistantWorld.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import { isoDate } from "../../support/tables.js";

// One model turn, end to end through the send use case and the scripted runtime. The person lists
// two unsent comments and sends with one of them; the model writes a comment of its own. Story 35
// and decision #200: the model reads only what the person listed, and what the assistant writes
// is unsent until the person sends it.

const ESCOLA = "Escola Básica de Marrazes";

function worldWithEscola(): World {
  return {
    store: new MemoryAssistantStore(),
    company: defaultCompany(),
    now: winterInstant(2, 12, 10, 0),
    concursos: [
      {
        titulo: ESCOLA,
        texto: `Anúncio público de ${ESCOLA}.`,
        entidade: "Município de Leiria",
        publicationDate: isoDate("02/12/2026"),
        distrito: "Leiria",
        concelho: "Leiria",
        freguesia: "União das freguesias de Marrazes e Barosa",
      },
    ],
    seeded: false,
    runtime: new ScriptedAssistantRuntime(),
    dailyLimit: 20,
    injectionToolResults: [],
    externalRequests: 0,
  };
}

/** The turn input of the last model call: the current turn, with its sent context and request. */
function turnInputOf(request: AssistantRunRequest | undefined): string {
  const turn = request?.messages.findLast((message) => message.role === "user");

  if (turn === undefined || turn.role !== "user") throw new Error("The model was not called.");

  return turn.content;
}

describe("a model turn writes an unsent comment, and reads only what the person lists", () => {
  it("writes the assistant's comment unsent, reads only the listed comment, and sends it on the next turn", async () => {
    const world = worldWithEscola();
    await ensureSeeded(world);

    const list = (
      await makeListLotes(world).execute({ company: world.company, now: world.now }, defaultSearch)
    ).getOrThrow();

    const loteId = list.groups.find((group) => group.titulo === ESCOLA)?.lotes[0]?.id;

    if (loteId === undefined) throw new Error("The listing has no Escola lote.");

    const contexts = world.store.contexts();

    const unlisted = ContextItem.comment({
      id: randomUUID(),
      companyId: world.company.id,
      ownerUserId: ANA_ID,
      author: "person",
      text: "Não é para já",
      targets: { kind: "lotes", ids: [loteId] },
      now: world.now,
    });

    const listed = ContextItem.comment({
      id: randomUUID(),
      companyId: world.company.id,
      ownerUserId: ANA_ID,
      author: "person",
      text: "Ver com a equipa",
      targets: { kind: "lotes", ids: [loteId] },
      now: world.now,
    });

    if (!unlisted.isOk || !listed.isOk) throw new Error("The comments must be valid.");

    await contexts.add(unlisted.value);
    await contexts.add(listed.value);

    const turns: AssistantRunRequest[] = [];

    world.customRuntime = new ScriptedAssistantRuntime(async (request) => {
      turns.push(request);

      if (turns.length === 1) {
        await request.tools.call("comment", { loteIds: [loteId], text: "Vale a pena ver o prazo" });
      }

      return {
        outcome: "completed",
        reply: "Feito.",
        modelMessages: [{ role: "assistant", content: "Feito." }],
      };
    });

    const useCase = makeSendUseCase(world, world.customRuntime);
    const view = viewDtoOf(DiscoveryView.initial());

    const first = await useCase.execute(contextFor(world), {
      text: "resume",
      itemIds: [listed.value.id],
      view,
      position: 1,
    });

    expect(first.isOk).toBe(true);

    // The model never reads the comment the person did not list.
    expect(turnInputOf(turns[0])).toContain("Ver com a equipa");
    expect(turnInputOf(turns[0])).not.toContain("Não é para já");

    const history = await world.store.conversations().history(world.company.id, ANA_ID);
    const firstMessage = history.messages[0]?.id;

    const unsent = await contexts.unsentOf(world.company.id, ANA_ID);
    const written = unsent.find((item) => item.author === "assistant");

    // Stored unsent: the assistant's comment is the person's, written in that reply, and not sent.
    expect(written?.text).toBe("Vale a pena ver o prazo");
    expect(written?.sentWithMessageId).toBeNull();
    expect(written?.writtenInMessageId).toBe(firstMessage);

    const second = await useCase.execute(contextFor(world), {
      text: "e este?",
      itemIds: written === undefined ? [] : [written.id],
      view,
      position: 2,
    });

    expect(second.isOk).toBe(true);

    // Sent with the second message, so the model reads it there, and only there.
    expect(turnInputOf(turns[1])).toContain("Vale a pena ver o prazo");

    const sent = await contexts.find(world.company.id, ANA_ID, written?.id ?? "");

    const secondMessage = (await world.store.conversations().history(world.company.id, ANA_ID))
      .messages[1]?.id;

    expect(sent?.sentWithMessageId).toBe(secondMessage);
    expect(sent?.writtenInMessageId).toBe(firstMessage);
  });
});
