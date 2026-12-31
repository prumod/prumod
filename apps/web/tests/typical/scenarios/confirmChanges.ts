import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  ConversationPositionConflict,
  ScriptedAssistantRuntime,
  type AssistantRunOutput,
  type ScriptedRunHandler,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import {
  ANA_ID,
  MemoryAssistantStore,
  type AssistantStore,
  answer,
  askAna,
  askNext,
  defaultCompany,
  ensureSeeded,
  contextFor,
  buildSendUseCase,
  type ConcursoInput,
} from "../../support/assistantWorld.js";
import { saveTurnUnderClaim } from "../../support/saveTurnUnderClaim.js";
import {
  DiscoveryView,
  defaultSearch,
  viewDtoOf,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  ChangeNotPending,
  companyName,
  confirmedMessage,
  conversationOf,
  lastMessageOf,
  type DataWorld,
} from "../../support/dataChangesWorld.js";

export const pombal: ConcursoInput = {
  titulo: "Escola de Pombal",
  texto: "Anúncio público de Escola de Pombal.",
  publicationDate: "2026-12-02",
  distrito: "Leiria",
  concelho: "Pombal",
  freguesia: "Todas",
};

const answersMarker = "Respostas da pessoa";

export const isResumed: (request: Parameters<ScriptedRunHandler>[0]) => boolean = (request) => {
  const last = request.messages.at(-1);

  return last?.role === "user" && last.content.includes(answersMarker);
};

export function worldWith(concursos: ConcursoInput[], handler: ScriptedRunHandler): DataWorld {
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

export function waiting(request: Parameters<ScriptedRunHandler>[0]): AssistantRunOutput {
  return {
    outcome: request.tools.hasPendingConfirmation() ? "awaitingConfirmation" : "completed",
    reply: "",
    modelMessages: [],
  };
}

export function done(): AssistantRunOutput {
  return {
    outcome: "completed",
    reply: "Feito.",
    modelMessages: [{ role: "assistant", content: "Feito." }],
  };
}

export async function pendingStepIds(world: DataWorld) {
  const message = await lastMessageOf(world);

  return {
    stepIds: message.steps.filter((step) => step.confirmation === "pending").map((step) => step.id),
    position: message.nextRunPosition,
  };
}

export async function confirmAll(world: DataWorld) {
  const { stepIds, position } = await pendingStepIds(world);

  await answer(world, stepIds, true, position);

  return confirmedMessage(world);
}

export type Stores = ReadonlyArray<readonly [string, () => Promise<AssistantStore>]>;

export function confirmedChangeSettledAfterFailure(stores: Stores) {
  describe.each(stores)(
    "a confirmed change is recorded before its write and settled after a failure, %s (review D, finding 1)",
    (_name, createStore) => {
      let store: AssistantStore;

      beforeAll(async () => {
        store = await createStore();
      });

      afterAll(async () => {
        await store?.close();
      });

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

      async function refuseOutcomeRecords(world: DataWorld) {
        if (world.store.refuseStepUpdates) {
          return world.store.refuseStepUpdates("OLD.applying AND NOT NEW.applying");
        }

        const refused = vi
          .spyOn(world.store.conversations(), "recordOutcome")
          .mockRejectedValue(new Error("The outcome's update failed."));

        return async () => refused.mockRestore();
      }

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

        await answer(world, stepIds, true, position);

        expect(world.confirmed?.isOk).toBe(true);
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

        expect(world.confirmed?.isOk).toBe(true);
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

        vi.spyOn(world.store.conversations(), "saveConfirmation").mockRejectedValueOnce(
          new Error("The final batch failed."),
        );
        await expect(answer(world, stepIds, true, position)).rejects.toThrow();

        const writes = countWrites(world);

        await answer(world, stepIds, true, position);

        expect(world.confirmed?.isOk ? null : world.confirmed?.error).toBeInstanceOf(
          ChangeNotPending,
        );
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

        expect(world.confirmed?.isOk ? null : world.confirmed?.error).toBeInstanceOf(
          ConversationPositionConflict,
        );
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

        let modelEntered: () => void = () => {};

        const entered = new Promise<void>((resolve) => {
          modelEntered = resolve;
        });

        let releaseModel: () => void = () => {};

        const held = new Promise<void>((resolve) => {
          releaseModel = resolve;
        });

        let sendInModel = false;

        world.runtime = new ScriptedAssistantRuntime(async () => {
          if (sendInModel) return done();

          sendInModel = true;
          modelEntered();
          await held;

          return done();
        });

        const late = buildSendUseCase(world).execute(contextFor(world), {
          text: "mostra o que há hoje",
          view: viewDtoOf(DiscoveryView.initial()),
          position: 2,
        });

        await entered;

        world.now = new Date(world.now.getTime() + 4 * 60_000);
        await confirmAll(world);
        releaseModel();

        const outcome = await late;

        expect(outcome.isOk ? null : outcome.error).toBeInstanceOf(ConversationPositionConflict);
        expect((await conversationOf(world)).messages.map((message) => message.position)).toEqual([
          1,
        ]);
      });

      it("settles a change that an earlier message left applying, on the next send (review E, finding 2)", async () => {
        const world = rename("Prumod Leiria");

        await askAna(world, "muda o nome da empresa para Prumod Leiria");
        await stopBeforeTheWrite(world);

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

        let turnBlock = "";

        world.runtime = new ScriptedAssistantRuntime(async (request) => {
          turnBlock =
            request.messages
              .flatMap((message) => ("content" in message ? [message.content] : []))
              .filter((content) => content.includes("--- Bloco do turno ---"))
              .at(-1) ?? "";

          return done();
        });

        await askNext(world, "mostra os lotes");

        expect(world.lastResult?.isOk ? world.lastResult.value.changedData : null).toBe(true);
        expect(turnBlock).toContain("Raio de pesquisa: 10 km");
        expect(turnBlock).not.toContain("Escola de Pombal");
      });
    },
  );
}

export function actionsThatAConfirmationCounts(stores: Stores) {
  describe.each(stores)(
    "the actions a confirmation counts, %s (review D, finding 5)",
    (_name, createStore) => {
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

        expect((await confirmAll(world)).reply).toBe(
          "Fiz 9 ações, que os passos acima mostram. Atingi o limite de 10 ações neste pedido, por isso 1 ação pedida ficou por fazer, e com ela o resto do pedido.",
        );
      });
    },
  );
}
