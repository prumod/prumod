import { describe, expect, it } from "vitest";
import {
  ScriptedAssistantRuntime,
  SetAssistantModeUseCase,
  type RecordedStep,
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

// Decision #279-7: «Desligado» refuses the data changes only. The context actions (a comment and a
// citation) are still allowed, because they change nothing the person has not yet reviewed.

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

async function idsOf(world: World) {
  await ensureSeeded(world);

  const list = (
    await makeListLotes(world).execute({ company: world.company, now: world.now }, defaultSearch)
  ).getOrThrow();

  const group = list.groups.find((each) => each.titulo === ESCOLA);
  const lote = group?.lotes.find((each) => each.numero === 1);

  if (group === undefined || lote === undefined)
    throw new Error("The listing has no Escola lote 1.");

  return { concursoId: group.concursoId, loteId: lote.id };
}

describe("«Desligado» still lets the assistant comment and cite, and refuses a data change", () => {
  it("writes the comment and the citation as unsent items, and refuses the company change", async () => {
    const world = worldWithEscola();
    const { concursoId, loteId } = await idsOf(world);

    await new SetAssistantModeUseCase(world.store.preferences()).execute(contextFor(world), {
      mode: "off",
    });

    const steps: RecordedStep[] = [];

    world.customRuntime = new ScriptedAssistantRuntime(async (request) => {
      const comment = await request.tools.call("comment", {
        loteIds: [loteId],
        text: "Vale a pena ver",
      });

      const cite = await request.tools.call("cite", {
        concursoId,
        field: "entidade",
        excerpt: "Município de Leiria",
      });

      const change = await request.tools.call("updateCompanyProfile", { name: "Outro nome" });

      steps.push(comment.step, cite.step, change.step);

      return {
        outcome: "completed",
        reply: "Feito.",
        modelMessages: [{ role: "assistant", content: "Feito." }],
      };
    });

    const sent = await makeSendUseCase(world, world.customRuntime).execute(contextFor(world), {
      text: "deixa notas e muda o nome",
      itemIds: [],
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    expect(sent.isOk).toBe(true);

    const [comment, cite, change] = steps;

    expect(comment).toMatchObject({ action: "comment", outcome: "applied" });
    expect(cite).toMatchObject({ action: "cite", outcome: "applied" });
    expect(change).toMatchObject({
      action: "updateCompanyProfile",
      outcome: "refused",
      reason: "dataChangesOff",
    });

    const unsent = await world.store.contexts().unsentOf(world.company.id, ANA_ID);

    // Both items share the clock's instant, so their order is not the point: their kind and author are.
    expect(unsent.map((item) => `${item.kind}:${item.author}`).sort()).toEqual([
      "citation:assistant",
      "comment:assistant",
    ]);
  });
});
