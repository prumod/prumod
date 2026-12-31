import { describe, expect, it } from "vitest";
import {
  ModelInput,
  ScriptedAssistantRuntime,
  type AssistantRunOutput,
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
  buildListLotes,
  buildSendUseCase,
  type World,
} from "../../support/assistantWorld.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import { isoDate } from "../../support/tables.js";

const ESCOLA = "Escola Básica de Marrazes";
const SECRET = "Texto rascunho do assistente, que a pessoa não enviou";

function worldWith(titulo: string): World {
  return {
    store: new MemoryAssistantStore(),
    company: defaultCompany(),
    now: winterInstant(2, 12, 10, 0),
    concursos: [
      {
        titulo,
        texto: `Anúncio público de ${titulo}.`,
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

async function commentRun(
  request: AssistantRunRequest,
  loteId: string,
  text: string,
): Promise<AssistantRunOutput> {
  const toolCallId = "call_comment_1";
  const input = { loteIds: [loteId], text };
  const { result } = await request.tools.call("comment", input);

  return {
    outcome: "completed",
    reply: "Feito.",
    modelMessages: [
      { role: "assistant", content: "", toolCalls: [{ toolCallId, toolName: "comment", input }] },
      { role: "tool", toolCallId, toolName: "comment", result },
      { role: "assistant", content: "Feito." },
    ],
  };
}

const plainRun: AssistantRunOutput = {
  outcome: "completed",
  reply: "Feito.",
  modelMessages: [{ role: "assistant", content: "Feito." }],
};

async function firstTurnWritesComment(world: World) {
  await ensureSeeded(world);

  const list = (
    await buildListLotes(world).execute({ company: world.company, now: world.now }, defaultSearch)
  ).getOrThrow();

  const loteId = list.groups.find((group) => group.titulo === ESCOLA)?.lotes[0]?.id;

  if (loteId === undefined) throw new Error("The listing has no Escola lote.");

  const requests: AssistantRunRequest[] = [];

  const runtime = new ScriptedAssistantRuntime(async (request) => {
    requests.push(request);

    return requests.length === 1 ? commentRun(request, loteId, SECRET) : plainRun;
  });

  world.customRuntime = runtime;

  const useCase = buildSendUseCase(world, runtime);
  const view = viewDtoOf(DiscoveryView.initial());

  const first = await useCase.execute(contextFor(world), {
    text: "escreve um comentário",
    itemIds: [],
    view,
    position: 1,
  });

  expect(first.isOk).toBe(true);

  const written = (await world.store.contexts().unsentOf(world.company.id, ANA_ID)).find(
    (item) => item.author === "assistant",
  );

  if (written === undefined) throw new Error("The assistant wrote no comment.");

  return { useCase, requests, written, view, runtime, contexts: world.store.contexts() };
}

function everythingRead(request: AssistantRunRequest | undefined): string {
  return JSON.stringify(request?.messages ?? []);
}

describe("the assistant's unsent comment text never reaches a later turn", () => {
  it("is not read by the next turn when the person leaves the comment unsent", async () => {
    const world = worldWith(ESCOLA);
    const { useCase, requests, view } = await firstTurnWritesComment(world);

    const second = await useCase.execute(contextFor(world), {
      text: "e agora?",
      itemIds: [],
      view,
      position: 2,
    });

    expect(second.isOk).toBe(true);

    expect(everythingRead(requests[1])).toContain("comment");
    expect(everythingRead(requests[1])).not.toContain(SECRET);
  });

  it("is not read by the next turn when the person edits the comment", async () => {
    const world = worldWith(ESCOLA);
    const { useCase, requests, written, view, contexts } = await firstTurnWritesComment(world);

    const edited = written.edit("Texto que a Ana escreveu", world.now);

    if (!edited.isOk) throw new Error("The edit must be valid.");

    await contexts.save(edited.value);

    await useCase.execute(contextFor(world), {
      text: "e agora?",
      itemIds: [],
      view,
      position: 2,
    });

    expect(everythingRead(requests[1])).not.toContain(SECRET);
    expect(everythingRead(requests[1])).not.toContain("Texto que a Ana escreveu");
  });

  it("is not read by the next turn when the person deletes the comment", async () => {
    const world = worldWith(ESCOLA);
    const { useCase, requests, written, view, contexts } = await firstTurnWritesComment(world);

    await contexts.remove(world.company.id, ANA_ID, written.id);

    await useCase.execute(contextFor(world), {
      text: "e agora?",
      itemIds: [],
      view,
      position: 2,
    });

    expect(everythingRead(requests[1])).not.toContain(SECRET);
  });

  it("is not in the summary that a compaction writes from the turn that wrote it", async () => {
    const world = worldWith(ESCOLA);
    const { requests, view, runtime, contexts } = await firstTurnWritesComment(world);

    world.modelInput = new ModelInput(1);

    const compacting = buildSendUseCase(world, runtime);

    for (const position of [2, 3, 4, 5, 6]) {
      const outcome = await compacting.execute(contextFor(world), {
        text: `pedido ${position}`,
        itemIds: [],
        view,
        position,
      });

      expect(outcome.isOk).toBe(true);
    }

    const summarised = runtime.summaryCalls;

    expect(summarised.length).toBeGreaterThan(0);
    expect(JSON.stringify(summarised)).not.toContain(SECRET);

    expect(everythingRead(requests.at(-1))).not.toContain(SECRET);

    expect(await contexts.unsentOf(world.company.id, ANA_ID)).toHaveLength(1);
  });
});
