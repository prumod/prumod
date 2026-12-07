import { describe, expect, it } from "vitest";
import {
  ContextItem,
  ScriptedAssistantRuntime,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DiscoveryView,
  defaultSearch,
  viewDtoOf,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  ANA_ID,
  DatabaseAssistantStore,
  MemoryAssistantStore,
  contextFor,
  defaultCompany,
  ensureSeeded,
  makeGetContext,
  makeListLotes,
  makeSendUseCase,
  type AssistantStore,
  type World,
} from "../../support/assistantWorld.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import { isoDate } from "../../support/tables.js";

// Story 30 (PRD #337): the «Comentado» mark comes from the person's comments, sent in the current
// conversation or not yet sent. A comment that went with a request or with its own message keeps its
// mark, on both stores.

const ESCOLA = "Escola Básica de Marrazes";

const STORES: ReadonlyArray<readonly [string, () => Promise<AssistantStore>]> = [
  ["in memory", async () => new MemoryAssistantStore()],
  ["the database", () => DatabaseAssistantStore.create()],
];

function worldOf(store: AssistantStore): World {
  return {
    store,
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

async function loteIdOf(world: World): Promise<string> {
  const list = (
    await makeListLotes(world).execute({ company: world.company, now: world.now }, defaultSearch)
  ).getOrThrow();

  const loteId = list.groups.find((group) => group.titulo === ESCOLA)?.lotes[0]?.id;

  if (loteId === undefined) throw new Error("The listing has no Escola lote.");

  return loteId;
}

describe.each(STORES)("the mark of a commented lote, with %s", (_name, createStore) => {
  it("stays when the comment went with a request", async () => {
    const world = worldOf(await createStore());

    try {
      await ensureSeeded(world);

      const loteId = await loteIdOf(world);

      const comment = ContextItem.comment({
        id: crypto.randomUUID(),
        companyId: world.company.id,
        ownerUserId: ANA_ID,
        author: "person",
        text: "Ver com a equipa",
        targets: { kind: "lotes", ids: [loteId] },
        now: world.now,
      });

      if (!comment.isOk) throw new Error("The comment must be valid.");

      await world.store.contexts().add(comment.value);

      const sent = await makeSendUseCase(world, world.runtime).execute(contextFor(world), {
        text: "resume",
        itemIds: [comment.value.id],
        view: viewDtoOf(DiscoveryView.initial()),
        position: 1,
      });

      expect(sent.isOk).toBe(true);

      const context = (await makeGetContext(world).execute(contextFor(world))).getOrThrow();

      // result verification: the comment is no longer unsent, and its lote is still marked
      expect(context.items).toEqual([]);
      expect(context.marks.loteIds).toContain(loteId);
    } finally {
      await world.store.close();
    }
  });

  it("stays when the comment went with its own message («Enviar ao assistente»)", async () => {
    const world = worldOf(await createStore());

    try {
      await ensureSeeded(world);

      const loteId = await loteIdOf(world);

      const sent = await makeSendUseCase(world, world.runtime).execute(contextFor(world), {
        comment: { loteIds: [loteId], text: "Vale a pena ver o prazo" },
        view: viewDtoOf(DiscoveryView.initial()),
        position: 1,
      });

      expect(sent.isOk).toBe(true);

      const context = (await makeGetContext(world).execute(contextFor(world))).getOrThrow();

      // result verification: the lote keeps its mark once the comment is sent in this conversation
      expect(context.marks.loteIds).toContain(loteId);
    } finally {
      await world.store.close();
    }
  });
});
