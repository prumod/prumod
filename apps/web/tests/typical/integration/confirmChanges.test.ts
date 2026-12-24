import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  confirmChangesInputSchema,
  ConversationPositionConflict,
  ScriptedAssistantRuntime,
  type AssistantRunOutput,
  type ScriptedRunHandler,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import {
  ANA_ID,
  DatabaseAssistantStore,
  MemoryAssistantStore,
  type AssistantStore,
  answer,
  askAna,
  askNext,
  defaultCompany,
  ensureSeeded,
  contextFor,
  makeSendUseCase,
  type ConcursoInput,
} from "../../support/assistantWorld.js";
import { saveTurnUnderClaim } from "../../support/saveTurnUnderClaim.js";
import { InMemoryCompanyRepositorySpy } from "../../../src/shared/modules/company/company.js";
import {
  DiscoveryView,
  defaultSearch,
  viewDtoOf,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  ChangeNotPending,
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

describe("a failure after the person confirms is not silent", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const renameThen = (resumed: () => Promise<AssistantRunOutput>) =>
    worldWith([], async (request) => {
      if (isResumed(request)) return resumed();

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

  const errorsLogged = () => vi.spyOn(console, "error").mockImplementation(() => {});

  it("logs an error that stops the resumed run and raises the alert, and keeps the applied change", async () => {
    const logged = errorsLogged();

    const world = renameThen(async () => {
      throw new TypeError("Resumed run failed with private text.");
    });

    await askAna(world, "muda o nome da empresa para Prumod Leiria");

    const message = await confirmAll(world);

    // result verification
    expect(message.outcome).toBe("unavailable");
    expect(await companyName(world)).toBe("Prumod Leiria");
    // communication verification: the error class only
    expect(world.alerts?.sent).toEqual(["assistant_model_failed"]);
    expect(logged.mock.calls).toEqual([
      [JSON.stringify({ event: "assistant_loop_failed", errorClass: "TypeError" })],
    ]);
  });

  it.each([
    ["error", ["assistant_model_failed"]],
    ["spendLimit", ["assistant_spend_limit_reached"]],
    ["dailyLimit", []],
  ] as const)("raises for a model unavailable by %s the alerts %j", async (reason, alerts) => {
    const world = renameThen(async () => ({
      outcome: "unavailable",
      reply: "O assistente não está disponível agora.",
      modelMessages: [],
      unavailableReason: reason,
    }));

    await askAna(world, "muda o nome da empresa para Prumod Leiria");
    await confirmAll(world);

    // communication verification
    expect(world.alerts?.sent).toEqual(alerts);
  });

  it("reports the work's own error when releasing the claim fails too, and logs the release", async () => {
    const logged = errorsLogged();
    const world = renameThen(async () => done());

    await askAna(world, "muda o nome da empresa para Prumod Leiria");

    const conversations = world.store.conversations();

    vi.spyOn(conversations, "saveConfirmation").mockRejectedValueOnce(
      new Error("The save failed."),
    );
    vi.spyOn(conversations, "releaseRequest").mockRejectedValueOnce(
      new RangeError("The release failed."),
    );

    // result verification
    await expect(confirmAll(world)).rejects.toThrow("The save failed.");
    expect(logged.mock.calls).toEqual([
      [JSON.stringify({ event: "assistant_claim_release_failed", errorClass: "RangeError" })],
    ]);
  });

  it("reports a failed write's own error when settling it fails too, and logs the settling", async () => {
    const logged = errorsLogged();
    const world = renameThen(async () => done());

    await askAna(world, "muda o nome da empresa para Prumod Leiria");
    await ensureSeeded(world);

    const companies = world.store.companies();
    const get = companies.get.bind(companies);
    let written = false;

    vi.spyOn(companies, "save").mockImplementation(async () => {
      written = true;

      throw new Error("The write failed.");
    });

    vi.spyOn(companies, "get").mockImplementation(async (id) => {
      if (written) throw new RangeError("The read failed.");

      return get(id);
    });

    // result verification
    await expect(confirmAll(world)).rejects.toThrow("The write failed.");
    expect(logged.mock.calls).toEqual([
      [JSON.stringify({ event: "assistant_settle_failed", errorClass: "RangeError" })],
    ]);
  });
});

describe("a confirmed change is recorded as soon as it is applied (risk gate 3, blocker 2)", () => {
  const rename = (...names: string[]) =>
    worldWith([], async (request) => {
      if (isResumed(request)) return done();

      for (const name of names) await request.tools.call("updateCompanyProfile", { name });

      return waiting(request);
    });

  const stepsOf = async (world: DataWorld) =>
    (await lastMessageOf(world)).steps
      .filter((step) => step.kind === "data")
      .map(({ confirmation, outcome, dataChanges }) => ({
        confirmation,
        outcome,
        changes: dataChanges.map(({ from, to }) => ({ from, to })),
      }));

  it("keeps an applied change's outcome when the final save of the confirmation fails", async () => {
    const world = rename("Prumod Leiria");

    await askAna(world, "muda o nome da empresa para Prumod Leiria");

    vi.spyOn(world.store.conversations(), "saveConfirmation").mockRejectedValueOnce(
      new Error("The final batch failed."),
    );

    await expect(confirmAll(world)).rejects.toThrow("The final batch failed.");

    // state verification: the change is applied, so the conversation no longer shows it waiting
    expect(await companyName(world)).toBe("Prumod Leiria");
    expect(await stepsOf(world)).toEqual([
      {
        confirmation: "confirmed",
        outcome: "applied",
        changes: [{ from: { text: "Prumod de teste" }, to: { text: "Prumod Leiria" } }],
      },
    ]);
  });

  it("answers a retry of that confirmation as no longer pending, and keeps the audit outcome", async () => {
    const world = rename("Prumod Leiria");

    await askAna(world, "muda o nome da empresa para Prumod Leiria");

    const { stepIds, position } = await pendingStepIds(world);

    vi.spyOn(world.store.conversations(), "saveConfirmation").mockRejectedValueOnce(
      new Error("The final batch failed."),
    );

    await expect(answer(world, stepIds, true, position)).rejects.toThrow();
    await answer(world, stepIds, true, position);

    // result verification: 409 «not pending», never a second apply that finds nothing to change
    expect(world.confirmed?.isOk).toBe(false);
    // state verification
    expect((await stepsOf(world))[0]).toMatchObject({
      confirmation: "confirmed",
      outcome: "applied",
    });
  });

  it("keeps the outcome of an earlier confirmed change when a later confirmed write fails", async () => {
    const world = rename("Primeiro", "Segundo");

    await askAna(world, "muda o nome duas vezes");
    await ensureSeeded(world);

    const companies = world.store.companies();
    const save = companies.save.bind(companies);
    let saves = 0;

    vi.spyOn(companies, "save").mockImplementation(async (company) => {
      saves += 1;

      if (saves > 1) throw new Error("The second write failed.");

      return save(company);
    });

    await expect(confirmAll(world)).rejects.toThrow("The second write failed.");

    // state verification: the first change keeps its outcome; the second was not written, and says so
    // (review D, finding 1b) with the values read when it was confirmed
    expect(await companyName(world)).toBe("Primeiro");
    expect(await stepsOf(world)).toEqual([
      {
        confirmation: "confirmed",
        outcome: "applied",
        changes: [{ from: { text: "Prumod de teste" }, to: { text: "Primeiro" } }],
      },
      {
        confirmation: "confirmed",
        outcome: "refused",
        changes: [{ from: { text: "Primeiro" }, to: { text: "Segundo" } }],
      },
    ]);
  });
});

describe.each([
  ["in memory", async (): Promise<AssistantStore> => new MemoryAssistantStore()],
  ["on the database", (): Promise<AssistantStore> => DatabaseAssistantStore.create()],
] as const)(
  "a confirmed change is recorded before its write and settled after a failure, %s (review D, finding 1)",
  (_name, createStore) => {
    let store: AssistantStore;

    beforeAll(async () => {
      store = await createStore();
    });

    afterAll(async () => {
      await store?.close();
    });

    // The store, and so its repositories, outlive each test: so would a spy on them.
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const rename = (...names: string[]) => {
      const world = worldWith([], async (request) => {
        if (isResumed(request)) return done();

        for (const name of names) await request.tools.call("updateCompanyProfile", { name });

        return waiting(request);
      });

      world.store = store;

      return world;
    };

    const stepsOf = async (world: DataWorld) =>
      (await lastMessageOf(world)).steps
        .filter((step) => step.kind === "data")
        .map(({ confirmation, outcome, reason, effect, dataChanges }) => ({
          confirmation,
          outcome,
          reason,
          effect,
          changes: dataChanges.map(({ from, to }) => ({ from, to })),
        }));

    const RENAMED = {
      confirmation: "confirmed",
      outcome: "applied",
      reason: undefined,
      effect: "Perfil da empresa atualizado (nome).",
      changes: [{ from: { text: "Prumod de teste" }, to: { text: "Prumod Leiria" } }],
    };

    /** The company's writes from now on: each one still runs. */
    function countWrites(world: DataWorld) {
      const companies = world.store.companies();
      const save = companies.save.bind(companies);
      let writes = 0;

      vi.spyOn(companies, "save").mockImplementation(async (update) => {
        writes += 1;

        return save(update);
      });

      return () => writes;
    }

    /** Every record of a write's outcome fails, as the step's own update did in the review's probe. */
    async function refuseOutcomeRecords(world: DataWorld) {
      if (world.store instanceof DatabaseAssistantStore) {
        return world.store.refuseStepUpdates("OLD.applying AND NOT NEW.applying");
      }

      const refused = vi
        .spyOn(world.store.conversations(), "recordOutcome")
        .mockRejectedValue(new Error("The outcome's update failed."));

      return async () => refused.mockRestore();
    }

    /**
     * A confirmation that recorded its intent and stopped before its write (a Worker that died): the
     * step is `applying`, with the change it planned, and its claim is gone.
     */
    async function stopBeforeTheWrite(world: DataWorld) {
      const conversations = world.store.conversations();
      const loaded = await conversations.load(world.company.id, ANA_ID, "2026-12-02");
      const message = loaded.messages.at(-1)!;
      const step = message.runs.at(-1)!.steps[0]!;
      const claimUntil = new Date(world.now.getTime() + 3 * 60_000);

      await conversations.claimRequest({
        companyId: world.company.id,
        ownerUserId: ANA_ID,
        usageDay: "2026-12-02",
        now: world.now,
        until: claimUntil,
      });
      await conversations.recordAnswer({
        companyId: world.company.id,
        ownerUserId: ANA_ID,
        messageId: message.id,
        claimUntil,
        answer: {
          stepId: step.id,
          confirmation: "applying",
          outcome: "applied",
          effect: "Perfil da empresa atualizado (nome).",
          dataChanges: step.dataChanges ?? [],
        },
      });
      await conversations.releaseRequest(world.company.id, ANA_ID, claimUntil);
    }

    it("settles a change whose outcome could not be recorded after its write: applied, on the page's retry, with no second write", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");

      const { stepIds, position } = await pendingStepIds(world);
      const restore = await refuseOutcomeRecords(world);

      await expect(answer(world, stepIds, true, position)).rejects.toThrow();
      await restore();

      const afterFailure = await stepsOf(world);
      const writes = countWrites(world);

      // The page still shows the change waiting, and answers it again.
      await answer(world, stepIds, true, position);

      // result verification
      expect(world.confirmed?.isOk).toBe(true);
      // state verification: written once, never shown waiting, and its own outcome kept
      expect(afterFailure).toEqual([{ ...RENAMED, confirmation: "applying" }]);
      expect(await companyName(world)).toBe("Prumod Leiria");
      expect(writes()).toBe(0);
      expect(await stepsOf(world)).toEqual([RENAMED]);
    });

    it("settles that change on the person's next request as well", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");

      const { stepIds, position } = await pendingStepIds(world);
      const restore = await refuseOutcomeRecords(world);

      await expect(answer(world, stepIds, true, position)).rejects.toThrow();
      await restore();

      const writes = countWrites(world);

      world.runtime = new ScriptedAssistantRuntime();
      await askNext(world, "mostra o que há hoje");

      const [first] = (await conversationOf(world)).messages;

      // state verification
      expect(writes()).toBe(0);
      expect(first?.steps.find((step) => step.kind === "data")).toMatchObject({
        confirmation: "confirmed",
        outcome: "applied",
        effect: RENAMED.effect,
      });
    });

    it("records a write that failed as refused, with nothing changed, and not as still applying", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");
      await ensureSeeded(world);

      vi.spyOn(world.store.companies(), "save").mockRejectedValueOnce(
        new Error("The write failed."),
      );

      await expect(confirmAll(world)).rejects.toThrow("The write failed.");

      // state verification
      expect(await companyName(world)).toBe("Prumod de teste");
      expect(await stepsOf(world)).toEqual([
        {
          ...RENAMED,
          outcome: "refused",
          reason: "writeFailed",
          effect:
            "A alteração não foi guardada porque houve um erro ao gravá-la. Pode pedi-la de novo.",
        },
      ]);
    });

    it("records a write whose answer was lost after it was written as applied", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");
      await ensureSeeded(world);

      const companies = world.store.companies();
      const save = companies.save.bind(companies);

      vi.spyOn(companies, "save").mockImplementationOnce(async (update) => {
        await save(update);

        throw new Error("The answer of the write was lost.");
      });

      await expect(confirmAll(world)).rejects.toThrow("The answer of the write was lost.");

      // state verification
      expect(await companyName(world)).toBe("Prumod Leiria");
      expect(await stepsOf(world)).toEqual([RENAMED]);
    });

    it("writes, once, on the page's retry, a confirmed change whose write never ran", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");

      const { stepIds, position } = await pendingStepIds(world);

      await stopBeforeTheWrite(world);

      const writes = countWrites(world);

      await answer(world, stepIds, true, position);

      // result verification
      expect(world.confirmed?.isOk).toBe(true);
      // state verification
      expect(writes()).toBe(1);
      expect(await companyName(world)).toBe("Prumod Leiria");
      expect(await stepsOf(world)).toEqual([RENAMED]);
    });

    it("refuses a change whose write may have run when the data changed since, and writes nothing", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");

      const { stepIds, position } = await pendingStepIds(world);

      await stopBeforeTheWrite(world);

      const company = await world.store.companies().get(world.company.id);

      await world.store
        .companies()
        .save(company!.updateProfile({ name: "Outro nome" }).getOrThrow());

      const writes = countWrites(world);

      await answer(world, stepIds, true, position);

      // state verification
      expect(writes()).toBe(0);
      expect(await companyName(world)).toBe("Outro nome");
      expect(await stepsOf(world)).toEqual([
        {
          ...RENAMED,
          outcome: "refused",
          reason: "changedMeanwhile",
          effect:
            "Não foi possível saber se a alteração ficou guardada, porque os dados mudaram entretanto.",
        },
      ]);
    });

    it("refuses with 409 a retry that answers a change already answered, and writes nothing", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");

      const { stepIds, position } = await pendingStepIds(world);

      // The change is answered, and the run that continues the message is not saved: the answered
      // change is still in the message's last run when the page retries.
      vi.spyOn(world.store.conversations(), "saveConfirmation").mockRejectedValueOnce(
        new Error("The final batch failed."),
      );
      await expect(answer(world, stepIds, true, position)).rejects.toThrow();

      const writes = countWrites(world);

      await answer(world, stepIds, true, position);

      // result verification
      expect(world.confirmed?.isOk ? null : world.confirmed?.error).toBeInstanceOf(
        ChangeNotPending,
      );
      // state verification
      expect(writes()).toBe(0);
      expect(await stepsOf(world)).toEqual([RENAMED]);
    });

    it("refuses with 409, and writes nothing, a change whose claim a later request took before it was recorded (review D, finding 2)", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");
      await ensureSeeded(world);

      const companies = world.store.companies();
      const get = companies.get.bind(companies);
      const laterUntil = new Date(world.now.getTime() + 7 * 60_000);

      // The confirmation reads the company, stalls past its lease, and a later request claims.
      vi.spyOn(companies, "get").mockImplementationOnce(async (id) => {
        await world.store.conversations().claimRequest({
          companyId: world.company.id,
          ownerUserId: ANA_ID,
          usageDay: "2026-12-02",
          now: new Date(laterUntil.getTime() - 3 * 60_000),
          until: laterUntil,
        });

        return get(id);
      });

      const writes = countWrites(world);

      await confirmAll(world).catch(() => undefined);

      // result verification
      expect(world.confirmed?.isOk ? null : world.confirmed?.error).toBeInstanceOf(
        ConversationPositionConflict,
      );
      // state verification: nothing written, the change still waits, the claim is the later one's
      expect(writes()).toBe(0);
      expect(await companyName(world)).toBe("Prumod de teste");
      expect(await stepsOf(world)).toMatchObject([{ confirmation: "pending" }]);
      expect(
        await world.store.conversations().holdsClaim(world.company.id, ANA_ID, laterUntil),
      ).toBe(true);
    });

    it("saves no turn of a send whose claim a later request took while the model answered (review E, finding 2)", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");
      await ensureSeeded(world);

      // The send is in the model, holding the conversation, when its lease runs out.
      let modelEntered: () => void = () => {};

      const entered = new Promise<void>((resolve) => {
        modelEntered = resolve;
      });

      let releaseModel: () => void = () => {};

      const held = new Promise<void>((resolve) => {
        releaseModel = resolve;
      });

      // The send's model call is the first one, and waits there until released. The confirmation's
      // call comes after and answers at once. (Not `isResumed`: a send's input carries the answers too.)
      let sendInModel = false;

      world.runtime = new ScriptedAssistantRuntime(async () => {
        if (sendInModel) return done();

        sendInModel = true;
        modelEntered();
        await held;

        return done();
      });

      const late = makeSendUseCase(world).execute(contextFor(world), {
        text: "mostra o que há hoje",
        view: viewDtoOf(DiscoveryView.initial()),
        position: 2,
      });

      await entered;

      // Four minutes later the person confirms the change, and the confirmation takes the conversation.
      world.now = new Date(world.now.getTime() + 4 * 60_000);
      await confirmAll(world);
      releaseModel();

      const outcome = await late;

      // result verification: the late send is refused as a position conflict
      expect(outcome.isOk ? null : outcome.error).toBeInstanceOf(ConversationPositionConflict);
      // state verification: no second message was saved
      expect((await conversationOf(world)).messages.map((message) => message.position)).toEqual([
        1,
      ]);
    });

    it("settles a change that an earlier message left applying, on the next send (review E, finding 2)", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");
      await stopBeforeTheWrite(world);

      // A later message is stored after the change was left applying, without settling it: the state
      // a late send left before the claim check (review E, finding 2).
      const conversations = world.store.conversations();
      const loaded = await conversations.load(world.company.id, ANA_ID, "2026-12-02");

      if (loaded.conversationId === null) throw new Error("The conversation is missing.");

      const until = new Date(world.now.getTime() + 3 * 60_000);

      await saveTurnUnderClaim(conversations, {
        companyId: world.company.id,
        ownerUserId: ANA_ID,
        conversationId: loaded.conversationId,
        createConversation: false,
        message: {
          id: randomUUID(),
          position: 2,
          kind: "request",
          text: "mostra o que há hoje",
          viewAtSend: defaultSearch,
          turnInput: "Bloco + Pedido",
          createdAt: world.now,
        },
        run: {
          id: randomUUID(),
          position: 1,
          modelMessages: [],
          outcome: "completed",
          reply: "Nada de novo.",
          createdAt: world.now,
        },
        steps: [],
        usageDay: "2026-12-02",
        claimUntil: until,
      });

      world.runtime = new ScriptedAssistantRuntime();
      await askNext(world, "mostra o que há hoje");

      // state verification: the earlier change is settled, written once, and its outcome kept
      const [first] = (await conversationOf(world)).messages;

      expect(first?.steps.find((step) => step.kind === "data")).toMatchObject({
        confirmation: "confirmed",
        outcome: "applied",
      });
      expect(await companyName(world)).toBe("Prumod Leiria");
    });

    it("settles a change left applying in a message that a summary covers, on the next send (review E2, finding 3)", async () => {
      const world = rename("Prumod Leiria");

      await askAna(world, "muda o nome da empresa para Prumod Leiria");
      await stopBeforeTheWrite(world);

      const conversations = world.store.conversations();
      const loaded = await conversations.load(world.company.id, ANA_ID, "2026-12-02");

      if (loaded.conversationId === null) throw new Error("The conversation is missing.");

      const laterId = randomUUID();

      // The later message carries a summary that covers the message with the applying change.
      await saveTurnUnderClaim(conversations, {
        companyId: world.company.id,
        ownerUserId: ANA_ID,
        conversationId: loaded.conversationId,
        createConversation: false,
        message: {
          id: laterId,
          position: 2,
          kind: "request",
          text: "mostra o que há hoje",
          viewAtSend: defaultSearch,
          turnInput: "Bloco + Pedido",
          createdAt: world.now,
        },
        run: {
          id: randomUUID(),
          position: 1,
          modelMessages: [],
          outcome: "completed",
          reply: "Nada de novo.",
          createdAt: world.now,
        },
        steps: [],
        summary: { messageId: laterId, text: "Resumo" },
        usageDay: "2026-12-02",
        claimUntil: new Date(world.now.getTime() + 3 * 60_000),
      });

      world.runtime = new ScriptedAssistantRuntime();
      await askNext(world, "mostra o que há hoje");

      // state verification: the covered change is settled too, written once, and its outcome kept
      const [first] = (await conversationOf(world)).messages;

      expect(first?.steps.find((step) => step.kind === "data")).toMatchObject({
        confirmation: "confirmed",
        outcome: "applied",
      });
      expect(await companyName(world)).toBe("Prumod Leiria");
    });

    it("builds the turn block and the search on the radius a settled change confirmed (review E, finding 3)", async () => {
      const world = worldWith([pombal], async (request) => {
        if (isResumed(request)) return done();

        await request.tools.call("updateCompanyProfile", { radiusKm: 10 });

        return waiting(request);
      });

      world.store = store;

      await askAna(world, "reduz o raio para 10 km");
      await stopBeforeTheWrite(world);

      // The next request settles the change before it lists the lotes and writes the turn block.
      let turnBlock = "";

      world.runtime = new ScriptedAssistantRuntime(async (request) => {
        // The turn block of this request is the last one: the earlier messages carry their own.
        turnBlock =
          request.messages
            .flatMap((message) => ("content" in message ? [message.content] : []))
            .filter((content) => content.includes("--- Bloco do turno ---"))
            .at(-1) ?? "";

        return done();
      });

      await askNext(world, "mostra os lotes");

      // result verification: the reply says the data may have changed
      expect(world.lastResult?.isOk ? world.lastResult.value.changedData : null).toBe(true);
      // state verification: the turn block has the confirmed radius, and no lote of the 50-km-only concurso
      expect(turnBlock).toContain("Raio de pesquisa: 10 km");
      expect(turnBlock).not.toContain("Escola de Pombal");
    });
  },
);

describe("a confirmation whose claim is no longer its own (risk gate 3, review of fix A, finding 5)", () => {
  const rename = (...names: string[]) =>
    worldWith([], async (request) => {
      if (isResumed(request)) return done();

      for (const name of names) await request.tools.call("updateCompanyProfile", { name });

      return waiting(request);
    });

  /** The first confirmed write returns after the claim's lease ran out and another request took it. */
  function takeTheClaimAfterTheFirstWrite(world: DataWorld, laterUntil: Date) {
    const companies = world.store.companies();
    const save = companies.save.bind(companies);

    vi.spyOn(companies, "save").mockImplementation(async (company) => {
      await save(company);
      await world.store.conversations().claimRequest({
        companyId: world.company.id,
        ownerUserId: ANA_ID,
        usageDay: "2026-12-02",
        now: new Date(laterUntil.getTime() - 3 * 60_000),
        until: laterUntil,
      });
    });
  }

  const stepsOf = async (world: DataWorld) =>
    (await lastMessageOf(world)).steps
      .filter((step) => step.kind === "data")
      .map(({ confirmation, outcome }) => ({ confirmation, outcome }));

  it("stops before the next change: no further write, a 409, and the outcome of the first kept", async () => {
    const world = rename("Primeiro", "Segundo");

    await askAna(world, "muda o nome duas vezes");
    await ensureSeeded(world);
    takeTheClaimAfterTheFirstWrite(world, new Date(world.now.getTime() + 7 * 60_000));

    await confirmAll(world).catch(() => undefined);

    // result verification
    expect(world.confirmed?.isOk ? null : world.confirmed?.error).toBeInstanceOf(
      ConversationPositionConflict,
    );
    // state verification: the second change was not applied, and the first keeps its outcome
    expect(await companyName(world)).toBe("Primeiro");
    expect(await stepsOf(world)).toEqual([
      { confirmation: "confirmed", outcome: "applied" },
      { confirmation: "pending", outcome: "awaitingConfirmation" },
    ]);
    expect((await lastMessageOf(world)).nextRunPosition).toBe(2);
  });

  it("stores no run, and leaves the later request's claim, when the claim was lost during the last write", async () => {
    const world = rename("Prumod Leiria");

    await askAna(world, "muda o nome da empresa para Prumod Leiria");
    await ensureSeeded(world);

    const laterUntil = new Date(world.now.getTime() + 7 * 60_000);

    takeTheClaimAfterTheFirstWrite(world, laterUntil);

    await confirmAll(world).catch(() => undefined);

    // result verification
    expect(world.confirmed?.isOk ? null : world.confirmed?.error).toBeInstanceOf(
      ConversationPositionConflict,
    );
    // state verification: the applied change keeps its outcome, no run follows, the claim is the later one's
    expect(await stepsOf(world)).toEqual([{ confirmation: "confirmed", outcome: "applied" }]);
    expect((await lastMessageOf(world)).nextRunPosition).toBe(2);
    expect(await world.store.conversations().holdsClaim(world.company.id, ANA_ID, laterUntil)).toBe(
      true,
    );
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

describe.each([
  ["in memory", async (): Promise<AssistantStore> => new MemoryAssistantStore()],
  ["on the database", (): Promise<AssistantStore> => DatabaseAssistantStore.create()],
] as const)("the actions a confirmation counts, %s (review D, finding 5)", (_name, createStore) => {
  let store: AssistantStore;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  it("does not count as an action a call that a guard refused before the confirmation", async () => {
    const world = worldWith([], async (request) => {
      if (isResumed(request)) {
        await request.tools.call("searchLotes", { distanceKm: 20 });

        return { outcome: "completed", reply: "", modelMessages: [] };
      }

      await request.tools.call("searchLotes", { distanceKm: "vinte" });

      for (let index = 1; index <= 8; index++) {
        await request.tools.call("searchLotes", { distanceKm: index });
      }

      await request.tools.call("updateCompanyProfile", { name: "Prumod Leiria" });

      return waiting(request);
    });

    world.store = store;

    await askAna(world, "pesquisa oito vezes e muda o nome");

    // result verification: the unreadable search took a slot and ran nothing; 8 searches and the
    // confirmed change ran, and the resumed run's search was refused
    expect((await confirmAll(world)).reply).toBe(
      "Fiz 9 ações, que os passos acima mostram. Atingi o limite de 10 ações neste pedido, por isso 1 ação pedida ficou por fazer, e com ela o resto do pedido.",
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
