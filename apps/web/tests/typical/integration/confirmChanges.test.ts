import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  confirmChangesInputSchema,
  ScriptedAssistantRuntime,
  type AssistantRunOutput,
  type ScriptedRunHandler,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import {
  ANA_ID,
  MemoryAssistantStore,
  answer,
  askAna,
  askNext,
  defaultCompany,
  ensureSeeded,
  type ConcursoInput,
} from "../../support/assistantWorld.js";
import { InMemoryCompanyRepositorySpy } from "../../../src/shared/modules/company/company.js";
import { DiscoveryView, defaultSearch } from "../../../src/shared/modules/discovery/discovery.js";
import {
  chooseMode,
  companyName,
  confirmedMessage,
  conversationOf,
  lastMessageOf,
  loteOf,
  type DataWorld,
} from "../../support/dataChangesWorld.js";

// Typical tests of ConfirmChangesUseCase (#280): the company and the categoria a confirmed change
// reads are the ones at the moment it applies, not the ones the proposal saw.

const pombal: ConcursoInput = {
  titulo: "Escola de Pombal",
  texto: "Anúncio público de Escola de Pombal.",
  publicationDate: "2026-12-02",
  distrito: "Leiria",
  concelho: "Pombal",
  freguesia: "Todas",
};

const answersMarker = "Respostas da pessoa";

const isResumed: (request: Parameters<ScriptedRunHandler>[0]) => boolean = (request) => {
  const last = request.messages.at(-1);

  return last?.role === "user" && last.content.includes(answersMarker);
};

function worldWith(concursos: ConcursoInput[], handler: ScriptedRunHandler): DataWorld {
  const company = defaultCompany();

  return {
    store: new MemoryAssistantStore(),
    company,
    now: winterInstant(2, 12, 10, 0),
    concursos,
    seeded: false,
    runtime: new ScriptedAssistantRuntime(handler),
    dailyLimit: 20,
    injectionToolResults: [],
    externalRequests: 0,
  };
}

/** The run ends with what its calls proposed, waiting for the person. */
function waiting(request: Parameters<ScriptedRunHandler>[0]): AssistantRunOutput {
  return {
    outcome: request.tools.hasPendingConfirmation() ? "awaitingConfirmation" : "completed",
    reply: "",
    modelMessages: [],
  };
}

function done(): AssistantRunOutput {
  return {
    outcome: "completed",
    reply: "Feito.",
    modelMessages: [{ role: "assistant", content: "Feito." }],
  };
}

async function pendingStepIds(world: DataWorld) {
  const message = await lastMessageOf(world);

  return {
    stepIds: message.steps.filter((step) => step.confirmation === "pending").map((step) => step.id),
    position: message.nextRunPosition,
  };
}

async function confirmAll(world: DataWorld) {
  const { stepIds, position } = await pendingStepIds(world);

  await answer(world, stepIds, true, position);

  return confirmedMessage(world);
}

describe("a confirmed change applies against the data at that moment", () => {
  it("refuses a lote that the confirmed new radius leaves outside", async () => {
    const world = worldWith([pombal], async (request) => {
      if (isResumed(request)) return done();

      const lote = await loteOf(world, "Escola de Pombal", 1);

      await request.tools.call("updateCompanyProfile", { radiusKm: 10 });
      await request.tools.call("setLoteCategoria", { loteId: lote.id, categoria: "1" });

      return waiting(request);
    });

    await askAna(world, "reduz o raio para 10 km e muda a categoria do lote");

    const message = await confirmAll(world);

    // result verification
    expect(
      message.steps
        .filter((step) => step.kind === "data")
        .map(({ action, outcome, reason }) => ({ action, outcome, reason })),
    ).toEqual([
      { action: "updateCompanyProfile", outcome: "applied", reason: undefined },
      { action: "setLoteCategoria", outcome: "refused", reason: "outsideRadius" },
    ]);
  });

  it("limits a search after the confirmation to the confirmed new radius", async () => {
    const world = worldWith([pombal], async (request) => {
      if (isResumed(request)) {
        await request.tools.call("searchLotes", { distanceKm: 30 });

        return done();
      }

      await request.tools.call("updateCompanyProfile", { radiusKm: 10 });

      return waiting(request);
    });

    await askAna(world, "reduz o raio para 10 km");

    const message = await confirmAll(world);

    const search = message.steps.find((step) => step.action === "searchLotes");

    // result verification
    expect(search?.outcome).toBe("limited");
    expect(search?.effect).toContain("10 km");
  });

  it("reads the old value of a change from the company as it is when the person confirms", async () => {
    const world = worldWith([], async (request) => {
      if (isResumed(request)) return done();

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

    await askAna(world, "muda o nome da empresa para Prumod Leiria");

    await ensureSeeded(world);

    const renamed = world.company.updateProfile({ name: "Nome de outra pessoa" });

    if (!renamed.isOk) throw new Error("Expected the rename to be valid.");

    await world.store.companies().save(renamed.value);

    const message = await confirmAll(world);

    const change = message.steps.find((step) => step.action === "updateCompanyProfile");

    // result verification
    expect(change?.dataChanges.map(({ from, to }) => ({ from, to }))).toEqual([
      { from: { text: "Nome de outra pessoa" }, to: { text: "Prumod Leiria" } },
    ]);
    expect(await companyName(world)).toBe("Prumod Leiria");
  });

  it("reads the second of two renames from the first one's result", async () => {
    const world = worldWith([], async (request) => {
      if (isResumed(request)) return done();

      await request.tools.call("updateCompanyProfile", { name: "Primeiro" });
      await request.tools.call("updateCompanyProfile", { name: "Segundo" });

      return waiting(request);
    });

    await askAna(world, "muda o nome duas vezes");

    const message = await confirmAll(world);

    // result verification
    expect(
      message.steps
        .filter((step) => step.action === "updateCompanyProfile")
        .flatMap((step) => step.dataChanges.map(({ from, to }) => ({ from, to }))),
    ).toEqual([
      { from: { text: "Prumod de teste" }, to: { text: "Primeiro" } },
      { from: { text: "Primeiro" }, to: { text: "Segundo" } },
    ]);
    expect((await conversationOf(world)).messages).toHaveLength(1);
  });
});

describe("the company a confirmation reads", () => {
  /** The reads of the company that `work` makes. */
  async function companyReadsBy(world: DataWorld, work: () => Promise<void>) {
    const companies = world.store.companies();

    if (!(companies instanceof InMemoryCompanyRepositorySpy)) {
      throw new Error("Expected the in-memory company repository.");
    }

    const before = companies.callsTo("get").length;

    await work();

    return companies.callsTo("get").length - before;
  }

  it("does not read the company when the person switched to «Desligado» before confirming", async () => {
    const world = worldWith([], async (request) => {
      if (isResumed(request)) return done();

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

    await askAna(world, "muda o nome da empresa para Prumod Leiria");
    await chooseMode(world, "off");

    const reads = await companyReadsBy(world, async () => {
      await confirmAll(world);
    });

    // result verification: nothing applied, so nothing needs the company as it is now
    expect(reads).toBe(0);
    expect(await companyName(world)).toBe("Prumod de teste");
  });

  it("reads the company once for a confirmed change that does not edit it", async () => {
    const world = worldWith([pombal], async (request) => {
      if (isResumed(request)) return done();

      const lote = await loteOf(world, "Escola de Pombal", 1);

      await request.tools.call("setLoteCategoria", { loteId: lote.id, categoria: "1" });

      return waiting(request);
    });

    await askAna(world, "muda a categoria do lote");

    const reads = await companyReadsBy(world, async () => {
      await confirmAll(world);
    });

    // result verification: before the change; the company is no different after it
    expect(reads).toBe(1);
  });

  it("reads the company again after a confirmed edit of it, for the run that continues", async () => {
    const world = worldWith([], async (request) => {
      if (isResumed(request)) return done();

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

    await askAna(world, "muda o nome da empresa para Prumod Leiria");

    const reads = await companyReadsBy(world, async () => {
      await confirmAll(world);
    });

    // result verification: before the change, and after it
    expect(reads).toBe(2);
  });
});

describe("the request that a confirmation continues", () => {
  it("lets the framework take only the steps the request has left", async () => {
    const seen: number[] = [];

    const world = worldWith([], async (request) => {
      if (isResumed(request)) {
        seen.push(request.maxSteps);

        return done();
      }

      for (let index = 1; index <= 9; index++) {
        await request.tools.call("searchLotes", { distanceKm: index });
      }

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

    await askAna(world, "pesquisa nove vezes e muda o nome");
    await confirmAll(world);

    // result verification: 9 searches and the change used the 10 actions; the final reply is left
    expect(seen).toEqual([2]);
  });

  it("stores the data changes of a chained confirmation as plain values", async () => {
    const world = worldWith([], async (request) => {
      if (isResumed(request)) {
        await request.tools.call("updateCompanyProfile", { name: "Segundo" });

        return waiting(request);
      }

      await request.tools.call("updateCompanyProfile", { name: "Primeiro" });

      return waiting(request);
    });

    await askAna(world, "muda o nome duas vezes, uma de cada vez");
    await confirmAll(world);

    const loaded = await world.store.conversations().load(world.company.id, ANA_ID, "2026-12-02");

    const chained = loaded.messages[0]?.runs[1]?.steps.flatMap((step) => step.dataChanges ?? []);

    // state verification
    expect(chained).toHaveLength(1);
    expect(Object.keys(chained?.[0] ?? {})).not.toContain("value");
  });

  it("answers a later request normally after a change left «Não confirmada»", async () => {
    const world = worldWith([], async (request) => {
      if (isResumed(request)) return done();

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

    await askAna(world, "muda o nome da empresa");

    // The scripted model of the product, which replies from the last message of the model input.
    world.runtime = new ScriptedAssistantRuntime();

    await askNext(world, "mostra o que há hoje");

    const message = await lastMessageOf(world);

    // result verification
    expect(message.steps.map((step) => step.action)).toEqual(["searchLotes"]);
  });
});

describe("the reply when the limit ends a request (review fix A, finding 6)", () => {
  it("counts an action that ran and was refused by its domain (a lote the table does not list) as an action that ran", async () => {
    const world = worldWith([], async (request) => {
      await request.tools.call("selectLotes", { loteIds: [randomUUID()], mode: "replace" });

      for (let index = 1; index <= 9; index++) {
        await request.tools.call("searchLotes", { distanceKm: index });
      }

      await request.tools.call("searchLotes", { distanceKm: 20 });

      return { outcome: "completed", reply: "", modelMessages: [] };
    });

    await askAna(world, "seleciona um lote e pesquisa nove vezes");

    // result verification: the selection ran and was refused, so 10 actions ran, not 9
    expect((await lastMessageOf(world)).reply).toBe(
      "Fiz 10 ações, que os passos acima mostram. Atingi o limite de 10 ações neste pedido, por isso 1 ação pedida ficou por fazer, e com ela o resto do pedido.",
    );
  });

  it("counts the actions that the request ran before a confirmation, not only those of the resumed run", async () => {
    const world = worldWith([], async (request) => {
      if (isResumed(request)) {
        await request.tools.call("searchLotes", { distanceKm: 20 });

        return { outcome: "completed", reply: "", modelMessages: [] };
      }

      for (let index = 1; index <= 9; index++) {
        await request.tools.call("searchLotes", { distanceKm: index });
      }

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

    await askAna(world, "pesquisa nove vezes e muda o nome");

    // result verification: 9 searches and the confirmed change ran; the resumed run's search was refused
    expect((await confirmAll(world)).reply).toBe(
      "Fiz 10 ações, que os passos acima mostram. Atingi o limite de 10 ações neste pedido, por isso 1 ação pedida ficou por fazer, e com ela o resto do pedido.",
    );
  });
});

describe("the scripted model's reply to the answers", () => {
  it("keeps the whole account of a cancelled change", async () => {
    const world = worldWith([], async () => done());

    world.runtime = new ScriptedAssistantRuntime();

    await askAna(world, "muda o nome da empresa para Prumod Leiria");

    const { stepIds, position } = await pendingStepIds(world);

    await answer(world, stepIds, false, position);

    // result verification
    expect(confirmedMessage(world).reply).toBe(
      "«updateCompanyProfile»: a pessoa cancelou; nada foi alterado.",
    );
  });
});

describe("the view a confirmation carries (PRD story 37, design «Confirmar?»)", () => {
  const resumedWith = (call: (request: Parameters<ScriptedRunHandler>[0]) => Promise<void>) =>
    worldWith([pombal], async (request) => {
      if (isResumed(request)) {
        await call(request);

        return done();
      }

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

  async function confirmWith(world: DataWorld, view: DiscoveryView) {
    const { stepIds, position } = await pendingStepIds(world);

    await answer(world, stepIds, true, position, view);

    if (!world.confirmed?.isOk)
      throw new Error("Expected the confirmation to continue the request.");

    return world.confirmed.value;
  }

  it("is required: a confirmation without a view is refused", () => {
    // result verification
    expect(
      confirmChangesInputSchema.safeParse({
        answers: [{ stepId: randomUUID(), confirmed: true }],
        position: 2,
      }).success,
    ).toBe(false);
  });

  it("applies a view action of the resumed run on the view the person has, and returns it", async () => {
    const world = resumedWith(async (request) => {
      await request.tools.call("setSort", { sort: "deadline" });
    });

    await askAna(world, "muda o nome e ordena por prazo");

    const reply = await confirmWith(
      world,
      DiscoveryView.of({ ...defaultSearch, distanceKm: 10 }, { loteIds: [], placeIds: [] }),
    );

    // result verification: the action applied at once, on top of the filter the person had
    expect(reply.message.steps.find((step) => step.action === "setSort")?.outcome).toBe("applied");
    expect(reply.view.search.sort).toBe("deadline");
    expect(reply.view.search.distanceKm).toBe(10);
  });

  it("returns the view unchanged, and no screen, when the resumed run changes nothing", async () => {
    const world = resumedWith(async () => undefined);

    await askAna(world, "muda o nome");

    const view = DiscoveryView.of(
      { ...defaultSearch, distanceKm: 10 },
      { loteIds: [], placeIds: [] },
    );

    const reply = await confirmWith(world, view);

    // result verification
    expect(
      DiscoveryView.same(DiscoveryView.of(reply.view.search, reply.view.selection), view),
    ).toBe(true);
    expect(reply.screen).toBeNull();
  });

  it("drops a selected lote that the table does not list, as a send does", async () => {
    const world = resumedWith(async () => undefined);

    await askAna(world, "muda o nome");

    const reply = await confirmWith(
      world,
      DiscoveryView.of(defaultSearch, { loteIds: [randomUUID()], placeIds: [] }),
    );

    // result verification
    expect(reply.view.selection.loteIds).toEqual([]);
  });

  it("keeps the assistant's comment (a «context» action, as its citation) in the resumed run, unsent and written in the message", async () => {
    let loteId = "";

    const world = resumedWith(async (request) => {
      await request.tools.call("comment", { loteIds: [loteId], text: "Ver o prazo" });
    });

    await askAna(world, "muda o nome e comenta o lote");

    loteId = (await loteOf(world, "Escola de Pombal", 1)).id;

    const reply = await confirmWith(world, DiscoveryView.initial());
    const unsent = await world.store.contexts().unsentOf(world.company.id, ANA_ID);

    // result verification: the step applied, and the comment waits unsent for the person
    expect(reply.message.steps.find((step) => step.action === "comment")?.outcome).toBe("applied");
    expect(
      unsent.map(({ author, text, sentWithMessageId, writtenInMessageId }) => ({
        author,
        text,
        sentWithMessageId,
        writtenInMessageId,
      })),
    ).toEqual([
      {
        author: "assistant",
        text: "Ver o prazo",
        sentWithMessageId: null,
        writtenInMessageId: reply.message.id,
      },
    ]);
  });
});
