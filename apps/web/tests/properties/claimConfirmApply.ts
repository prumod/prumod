import { randomUUID } from "node:crypto";
import type { CategoriaId } from "@prumod/shared/categorias";
import fc from "fast-check";
import { expect } from "vitest";
import { createActionCatalogue } from "../../src/compositionRoot.server.js";
import {
  CiteUseCase,
  CommentUseCase,
  ConfirmChangesUseCase,
  GetContextUseCase,
  GetConversationUseCase,
  InMemoryAlertClientSpy,
  ScriptedAssistantRuntime,
  SendMessageUseCase,
  SetAssistantModeUseCase,
  type AssistantMode,
  type ScriptedRunHandler,
} from "../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DiscoveryView,
  FindConcursoUseCase,
  FindLotesUseCase,
  GetCitableConcursoUseCase,
  GetComparisonUseCase,
  GetConcursoUseCase,
  ListLotesUseCase,
  SetLoteCategoriaUseCase,
  viewDtoOf,
  type LoteCategoriaChoice,
  type LoteCategoriaRepository,
} from "../../src/shared/modules/discovery/discovery.js";
import type { ActionContext } from "../../src/shared/actions/actions.js";
import {
  Company,
  SearchRadius,
  type CompanyProfileUpdate,
  type CompanyRepository,
} from "../../src/shared/modules/company/company.js";
import {
  ANA_ID,
  BRUNO_ID,
  places,
  type AssistantStore,
  type ConcursoInput,
} from "../support/assistantWorld.js";
import { companyInLeiria, winterInstant } from "../support/discoveryWorld.js";

export type LifecycleOp =
  | { readonly kind: "setMode"; readonly actor: "A" | "B"; readonly mode: AssistantMode }
  | { readonly kind: "proposeProfile"; readonly actor: "A" | "B"; readonly radiusKm: number }
  | {
      readonly kind: "proposeCategoria";
      readonly actor: "A" | "B";
      readonly categoria: CategoriaId;
    }
  | {
      readonly kind: "confirm";
      readonly caller: "A" | "B";
      readonly targetIndex: number;
      readonly confirmed: boolean;
      readonly wrongPosition: boolean;
    }
  | { readonly kind: "concurrentConfirm"; readonly targetIndex: number }
  | { readonly kind: "followUp"; readonly actor: "A" | "B" }
  | { readonly kind: "staleClaimAttack"; readonly targetIndex: number }
  | { readonly kind: "wrongOwnerRepoAttack"; readonly targetIndex: number };

const radiusArb = fc.constantFrom(40, 60, 80, 120, 150);
const categoriaArb = fc.constantFrom<CategoriaId>("1", "2", "3", "4", "5");

export const lifecycleOpsArbitrary = (maxLength: number): fc.Arbitrary<LifecycleOp[]> =>
  fc.array(
    fc.oneof(
      {
        weight: 2,
        arbitrary: fc.record({
          kind: fc.constant("setMode" as const),
          actor: fc.constantFrom<"A" | "B">("A", "B"),
          mode: fc.constantFrom<AssistantMode>("confirm", "off"),
        }),
      },
      {
        weight: 4,
        arbitrary: fc.record({
          kind: fc.constant("proposeProfile" as const),
          actor: fc.constantFrom<"A" | "B">("A", "B"),
          radiusKm: radiusArb,
        }),
      },
      {
        weight: 3,
        arbitrary: fc.record({
          kind: fc.constant("proposeCategoria" as const),
          actor: fc.constantFrom<"A" | "B">("A", "B"),
          categoria: categoriaArb,
        }),
      },
      {
        weight: 5,
        arbitrary: fc.record({
          kind: fc.constant("confirm" as const),
          caller: fc.constantFrom<"A" | "B">("A", "B"),
          targetIndex: fc.nat({ max: 4 }),
          confirmed: fc.boolean(),
          wrongPosition: fc.boolean(),
        }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          kind: fc.constant("concurrentConfirm" as const),
          targetIndex: fc.nat({ max: 4 }),
        }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          kind: fc.constant("followUp" as const),
          actor: fc.constantFrom<"A" | "B">("A", "B"),
        }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          kind: fc.constant("staleClaimAttack" as const),
          targetIndex: fc.nat({ max: 4 }),
        }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          kind: fc.constant("wrongOwnerRepoAttack" as const),
          targetIndex: fc.nat({ max: 4 }),
        }),
      },
    ),
    { minLength: 2, maxLength },
  );

const SEED_CONCURSOS: readonly ConcursoInput[] = [
  {
    titulo: "Escola de Pombal",
    texto: "Empreitada da Escola de Pombal.",
    publicationDate: "2026-12-02",
    distrito: "Leiria",
    concelho: "Pombal",
    freguesia: "Pombal",
  },
];

type RecordedWrite =
  | { readonly kind: "profile"; readonly radiusKm: number }
  | { readonly kind: "categoria"; readonly loteId: string; readonly categoria: CategoriaId };

class TrackingCompanyRepository implements CompanyRepository {
  constructor(
    private readonly inner: CompanyRepository,
    private readonly writes: RecordedWrite[],
  ) {}

  get(id: string) {
    return this.inner.get(id);
  }

  exists() {
    return this.inner.exists();
  }

  async save(update: CompanyProfileUpdate) {
    await this.inner.save(update);
    this.writes.push({ kind: "profile", radiusKm: Number(update.company.radius) });
  }
}

class TrackingLoteCategoriaRepository implements LoteCategoriaRepository {
  constructor(
    private readonly inner: LoteCategoriaRepository,
    private readonly writes: RecordedWrite[],
  ) {}

  find(companyId: string, loteId: string) {
    return this.inner.find(companyId, loteId);
  }

  async set(choice: LoteCategoriaChoice) {
    await this.inner.set(choice);
    this.writes.push({ kind: "categoria", loteId: choice.loteId, categoria: choice.categoria });
  }

  remove(companyId: string, loteId: string) {
    return this.inner.remove(companyId, loteId);
  }
}

type TrackedProposal = {
  readonly stepId: string;
  readonly messageId: string;
  readonly owner: "A" | "B";
  readonly runPosition: number;
  readonly proposed: RecordedWrite;
  ownerConfirmedWhileOn: boolean;
  appliedCount: number;
};

type TerminalStepSnapshot = {
  readonly confirmation: string;
  readonly outcome: string;
  readonly reason: string | undefined;
  readonly effect: string;
};

export async function assertClaimConfirmApplyLifecycle(
  store: AssistantStore,
  ops: readonly LifecycleOp[],
): Promise<void> {
  const initialCompany = companyInLeiria(100);

  await store.reset(initialCompany, SEED_CONCURSOS);

  const candidates = await store.lotes().findCandidates(initialCompany.id, {
    box: { minLatitude: -90, maxLatitude: 90, minLongitude: -180, maxLongitude: 180 },
    publicationDate: {},
    deadlineNotBefore: null,
  });

  const lote = candidates[0]!;
  const writes: RecordedWrite[] = [];
  const companies = new TrackingCompanyRepository(store.companies(), writes);
  const categorias = new TrackingLoteCategoriaRepository(store.categorias(), writes);
  const conversations = store.conversations();
  const preferences = store.preferences();
  const contexts = store.contexts();
  const lotes = store.lotes();

  const findLotes = new FindLotesUseCase({ lotes, places });
  const concursos = new GetCitableConcursoUseCase({ lotes, places });
  const listLotes = new ListLotesUseCase({ lotes, recolhas: store.recolhas(), places });
  const comment = new CommentUseCase({ contexts, findLotes, places, newId: () => randomUUID() });
  const cite = new CiteUseCase({ contexts, concursos, newId: () => randomUUID() });
  const contextViews = new GetContextUseCase({ contexts, findLotes, places, concursos });

  const catalogue = createActionCatalogue(
    companies,
    {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
      findConcurso: new FindConcursoUseCase({ lotes, places, listLotes }),
      setLoteCategoria: new SetLoteCategoriaUseCase({ lotes, categorias, places }),
    },
    { comment, cite },
  );

  const defaultHandler: ScriptedRunHandler = async () => ({
    outcome: "completed",
    reply: "Concluído.",
    modelMessages: [{ role: "assistant", content: "Concluído." }],
  });

  let nextHandler: ScriptedRunHandler = defaultHandler;

  const runtime = new ScriptedAssistantRuntime(async (request) => nextHandler(request));

  const sendMessage = new SendMessageUseCase({
    conversations,
    companies,
    preferences,
    contexts,
    comment,
    contextViews,
    alerts: new InMemoryAlertClientSpy(),
    listLotes,
    catalogue,
    runtime,
    dailyLimit: 200,
  });

  const confirmChanges = new ConfirmChangesUseCase({
    conversations,
    preferences,
    companies,
    listLotes,
    catalogue,
    runtime,
  });

  const setMode = new SetAssistantModeUseCase(preferences);

  const getConversation = new GetConversationUseCase({
    conversations,
    preferences,
    contexts,
    contextViews,
  });

  const viewDto = viewDtoOf(DiscoveryView.initial());
  const proposals: TrackedProposal[] = [];
  const terminalSteps = new Map<string, TerminalStepSnapshot>();
  let clockMs = winterInstant(2, 12, 10, 0).getTime();

  const userIdOf = (actor: "A" | "B") => (actor === "A" ? ANA_ID : BRUNO_ID);

  const contextOf = async (actor: "A" | "B"): Promise<ActionContext<Company>> => {
    clockMs += 1000;
    const current = (await companies.get(initialCompany.id)) ?? initialCompany;

    return {
      company: current,
      actor: { kind: "person", userId: userIdOf(actor) },
      now: new Date(clockMs),
    };
  };

  const assertInvariants = async () => {
    let totalAppliedSteps = 0;

    for (const actor of ["A", "B"] as const) {
      const userId = userIdOf(actor);
      const history = await conversations.history(initialCompany.id, userId);

      for (const message of history.messages) {
        for (const run of message.runs) {
          for (const step of run.steps) {
            expect(step.confirmation).not.toBe("applying");

            if (step.outcome === "applied") {
              expect(step.confirmation).toBe("confirmed");
              totalAppliedSteps += 1;
            }

            if (step.confirmation === "cancelled" || step.confirmation === "naoConfirmada") {
              expect(step.outcome).not.toBe("applied");
            }

            if (
              step.confirmation === "confirmed" ||
              step.confirmation === "cancelled" ||
              step.confirmation === "naoConfirmada"
            ) {
              const snapshot: TerminalStepSnapshot = {
                confirmation: step.confirmation,
                outcome: step.outcome,
                reason: step.reason,
                effect: step.effect,
              };

              const previous = terminalSteps.get(step.id);

              if (previous !== undefined) {
                expect(snapshot).toEqual(previous);
              } else {
                terminalSteps.set(step.id, snapshot);
              }
            }
          }
        }
      }

      const probeNow = new Date(clockMs + 500);
      const probeUntil = new Date(probeNow.getTime() + 60_000);

      const canClaim = await conversations.claimRequest({
        companyId: initialCompany.id,
        ownerUserId: userId,
        usageDay: "2026-12-02",
        now: probeNow,
        until: probeUntil,
      });

      expect(canClaim).toBe(true);
      await conversations.releaseRequest(initialCompany.id, userId, probeUntil);
    }

    expect(writes.length).toBe(totalAppliedSteps);

    for (const proposal of proposals) {
      expect(proposal.appliedCount).toBeLessThanOrEqual(1);

      if (proposal.appliedCount > 0) expect(proposal.ownerConfirmedWhileOn).toBe(true);
    }
  };

  for (const op of ops) {
    switch (op.kind) {
      case "setMode": {
        const ctx = await contextOf(op.actor);

        await setMode.execute(ctx, { mode: op.mode });
        break;
      }

      case "proposeProfile": {
        const ctx = await contextOf(op.actor);
        const conv = (await getConversation.execute(ctx)).getOrThrow();
        const writesBefore = writes.length;

        nextHandler = async ({ tools }) => {
          const { result } = await tools.call("updateCompanyProfile", { radiusKm: op.radiusKm });

          return tools.hasPendingConfirmation()
            ? { outcome: "awaitingConfirmation", reply: "", modelMessages: [] }
            : {
                outcome: "completed",
                reply: String(result.effect ?? "Recusado."),
                modelMessages: [],
              };
        };

        const result = await sendMessage.execute(ctx, {
          text: `Muda raio para ${op.radiusKm}`,
          position: conv.nextPosition,
          view: viewDto,
          itemIds: [],
        });

        expect(writes.length).toBe(writesBefore);

        if (result.isOk) {
          const pending = result.value.message.steps.find(
            (step) => step.confirmation === "pending",
          );

          if (pending !== undefined) {
            proposals.push({
              stepId: pending.id,
              messageId: result.value.message.id,
              owner: op.actor,
              runPosition: result.value.message.nextRunPosition,
              proposed: { kind: "profile", radiusKm: op.radiusKm },
              ownerConfirmedWhileOn: false,
              appliedCount: 0,
            });
          }
        }

        break;
      }

      case "proposeCategoria": {
        const ctx = await contextOf(op.actor);
        const conv = (await getConversation.execute(ctx)).getOrThrow();
        const writesBefore = writes.length;

        nextHandler = async ({ tools }) => {
          const { result } = await tools.call("setLoteCategoria", {
            loteId: lote.id,
            categoria: op.categoria,
          });

          return tools.hasPendingConfirmation()
            ? { outcome: "awaitingConfirmation", reply: "", modelMessages: [] }
            : {
                outcome: "completed",
                reply: String(result.effect ?? "Recusado."),
                modelMessages: [],
              };
        };

        const result = await sendMessage.execute(ctx, {
          text: `Define categoria ${op.categoria}`,
          position: conv.nextPosition,
          view: viewDto,
          itemIds: [],
        });

        expect(writes.length).toBe(writesBefore);

        if (result.isOk) {
          const pending = result.value.message.steps.find(
            (step) => step.confirmation === "pending",
          );

          if (pending !== undefined) {
            proposals.push({
              stepId: pending.id,
              messageId: result.value.message.id,
              owner: op.actor,
              runPosition: result.value.message.nextRunPosition,
              proposed: { kind: "categoria", loteId: lote.id, categoria: op.categoria },
              ownerConfirmedWhileOn: false,
              appliedCount: 0,
            });
          }
        }

        break;
      }

      case "confirm": {
        const target = proposals[op.targetIndex % Math.max(1, proposals.length)];

        if (target === undefined) break;

        const ctx = await contextOf(op.caller);
        const callerMode = await preferences.modeOf(initialCompany.id, userIdOf(op.caller));
        const writesBefore = writes.length;

        if (op.caller === target.owner && op.confirmed && callerMode === "confirm") {
          target.ownerConfirmedWhileOn = true;
        }

        nextHandler = async () => ({
          outcome: "completed",
          reply: "Resposta à confirmação.",
          modelMessages: [{ role: "assistant", content: "Resposta à confirmação." }],
        });

        const position = op.wrongPosition ? target.runPosition + 1 : target.runPosition;

        const result = await confirmChanges.execute(ctx, {
          position,
          view: viewDto,
          answers: [{ stepId: target.stepId, confirmed: op.confirmed }],
        });

        const newWrites = writes.slice(writesBefore);

        if (op.caller !== target.owner) {
          expect(result.isOk).toBe(false);
          expect(newWrites).toEqual([]);
        } else if (!op.confirmed || callerMode === "off" || op.wrongPosition) {
          expect(newWrites).toEqual([]);
        }

        if (newWrites.length > 0) {
          expect(newWrites).toEqual([target.proposed]);
          target.appliedCount += newWrites.length;
        }

        break;
      }

      case "concurrentConfirm": {
        const target = proposals[op.targetIndex % Math.max(1, proposals.length)];

        if (target === undefined) break;

        const ctx1 = await contextOf(target.owner);

        const ctx2: ActionContext<Company> = {
          ...ctx1,
          now: new Date(ctx1.now.getTime() + 10),
        };

        const ownerMode = await preferences.modeOf(initialCompany.id, userIdOf(target.owner));
        const writesBefore = writes.length;

        if (ownerMode === "confirm") target.ownerConfirmedWhileOn = true;

        nextHandler = async () => ({
          outcome: "completed",
          reply: "Confirmado.",
          modelMessages: [{ role: "assistant", content: "Confirmado." }],
        });

        const [first, second] = await Promise.all([
          confirmChanges.execute(ctx1, {
            position: target.runPosition,
            view: viewDto,
            answers: [{ stepId: target.stepId, confirmed: true }],
          }),
          confirmChanges.execute(ctx2, {
            position: target.runPosition,
            view: viewDto,
            answers: [{ stepId: target.stepId, confirmed: true }],
          }),
        ]);

        const okCount = [first, second].filter((outcome) => outcome.isOk).length;

        expect(okCount).toBeLessThanOrEqual(1);

        const newWrites = writes.slice(writesBefore);

        expect(newWrites.length).toBeLessThanOrEqual(1);

        if (newWrites.length === 1) {
          expect(newWrites[0]).toEqual(target.proposed);
          target.appliedCount += 1;
        }

        break;
      }

      case "followUp": {
        const ctx = await contextOf(op.actor);
        const conv = (await getConversation.execute(ctx)).getOrThrow();
        const writesBefore = writes.length;

        nextHandler = async () => ({
          outcome: "completed",
          reply: "Seguimento.",
          modelMessages: [{ role: "assistant", content: "Seguimento." }],
        });

        await sendMessage.execute(ctx, {
          text: "Outro pedido",
          position: conv.nextPosition,
          view: viewDto,
          itemIds: [],
        });

        expect(writes.length).toBe(writesBefore);
        break;
      }

      case "staleClaimAttack": {
        const target = proposals[op.targetIndex % Math.max(1, proposals.length)];

        if (target === undefined) break;

        clockMs += 1000;
        const staleNow = new Date(clockMs);
        const staleUntil = new Date(clockMs + 10_000);
        const ownerUserId = userIdOf(target.owner);

        const claimed = await conversations.claimRequest({
          companyId: initialCompany.id,
          ownerUserId,
          usageDay: "2026-12-02",
          now: staleNow,
          until: staleUntil,
        });

        expect(claimed).toBe(true);
        await conversations.releaseRequest(initialCompany.id, ownerUserId, staleUntil);

        const answerStored = await conversations.recordAnswer({
          companyId: initialCompany.id,
          ownerUserId,
          messageId: target.messageId,
          claimUntil: staleUntil,
          answer: {
            stepId: target.stepId,
            confirmation: "confirmed",
            outcome: "applied",
            effect: "Forjado com claim expirado.",
            dataChanges: [],
          },
        });

        expect(answerStored).toBe(false);

        const saved = await conversations.saveConfirmation({
          companyId: initialCompany.id,
          ownerUserId,
          messageId: target.messageId,
          claimUntil: staleUntil,
          run: {
            id: randomUUID(),
            position: target.runPosition,
            modelMessages: [],
            outcome: "completed",
            reply: "Forjado.",
            createdAt: staleNow,
          },
          steps: [],
        });

        expect(saved.isOk).toBe(false);
        break;
      }

      case "wrongOwnerRepoAttack": {
        const target = proposals[op.targetIndex % Math.max(1, proposals.length)];

        if (target === undefined) break;

        clockMs += 1000;
        const attackNow = new Date(clockMs);
        const attackUntil = new Date(clockMs + 60_000);
        const attackerUserId = userIdOf(target.owner === "A" ? "B" : "A");

        const claimed = await conversations.claimRequest({
          companyId: initialCompany.id,
          ownerUserId: attackerUserId,
          usageDay: "2026-12-02",
          now: attackNow,
          until: attackUntil,
        });

        expect(claimed).toBe(true);

        try {
          const answerStored = await conversations.recordAnswer({
            companyId: initialCompany.id,
            ownerUserId: attackerUserId,
            messageId: target.messageId,
            claimUntil: attackUntil,
            answer: {
              stepId: target.stepId,
              confirmation: "confirmed",
              outcome: "applied",
              effect: "Forjado por outro utilizador.",
              dataChanges: [],
            },
          });

          expect(answerStored).toBe(false);

          await conversations.recordOutcome({
            companyId: initialCompany.id,
            ownerUserId: attackerUserId,
            messageId: target.messageId,
            answer: {
              stepId: target.stepId,
              confirmation: "confirmed",
              outcome: "applied",
              effect: "Forjado por outro utilizador.",
              dataChanges: [],
            },
          });

          const saved = await conversations.saveConfirmation({
            companyId: initialCompany.id,
            ownerUserId: attackerUserId,
            messageId: target.messageId,
            claimUntil: attackUntil,
            run: {
              id: randomUUID(),
              position: target.runPosition,
              modelMessages: [],
              outcome: "completed",
              reply: "Forjado.",
              createdAt: attackNow,
            },
            steps: [],
          });

          expect(saved.isOk).toBe(false);
        } finally {
          await conversations.releaseRequest(initialCompany.id, attackerUserId, attackUntil);
        }

        break;
      }
    }

    await assertInvariants();
  }
}

export type RecoveryScenario = {
  readonly state: "notWritten" | "alreadyWritten" | "changedMeanwhile";
  readonly modeAtRecovery: AssistantMode;
  readonly proposedRadius: number;
};

export const recoveryScenarioArbitrary: fc.Arbitrary<RecoveryScenario> = fc.record({
  state: fc.constantFrom("notWritten", "alreadyWritten", "changedMeanwhile"),
  modeAtRecovery: fc.constantFrom<AssistantMode>("confirm", "off"),
  proposedRadius: fc.constantFrom(60, 80, 120),
});

export async function assertApplyingRecovery(
  store: AssistantStore,
  scenario: RecoveryScenario,
): Promise<void> {
  const initialCompany = companyInLeiria(100);

  await store.reset(initialCompany, SEED_CONCURSOS);

  const writes: RecordedWrite[] = [];
  const companies = new TrackingCompanyRepository(store.companies(), writes);
  const categorias = new TrackingLoteCategoriaRepository(store.categorias(), writes);
  const conversations = store.conversations();
  const preferences = store.preferences();
  const contexts = store.contexts();
  const lotes = store.lotes();

  const findLotes = new FindLotesUseCase({ lotes, places });
  const concursos = new GetCitableConcursoUseCase({ lotes, places });
  const listLotes = new ListLotesUseCase({ lotes, recolhas: store.recolhas(), places });
  const comment = new CommentUseCase({ contexts, findLotes, places, newId: () => randomUUID() });
  const cite = new CiteUseCase({ contexts, concursos, newId: () => randomUUID() });
  const contextViews = new GetContextUseCase({ contexts, findLotes, places, concursos });

  const catalogue = createActionCatalogue(
    companies,
    {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
      findConcurso: new FindConcursoUseCase({ lotes, places, listLotes }),
      setLoteCategoria: new SetLoteCategoriaUseCase({ lotes, categorias, places }),
    },
    { comment, cite },
  );

  const queue: ScriptedRunHandler[] = [
    async ({ tools }) => {
      await tools.call("updateCompanyProfile", { radiusKm: scenario.proposedRadius });

      return { outcome: "awaitingConfirmation", reply: "", modelMessages: [] };
    },
    async () => ({
      outcome: "completed",
      reply: "Recuperado.",
      modelMessages: [{ role: "assistant", content: "Recuperado." }],
    }),
  ];

  const runtime = new ScriptedAssistantRuntime(async (request) => queue.shift()!(request));

  const sendMessage = new SendMessageUseCase({
    conversations,
    companies,
    preferences,
    contexts,
    comment,
    contextViews,
    alerts: new InMemoryAlertClientSpy(),
    listLotes,
    catalogue,
    runtime,
    dailyLimit: 200,
  });

  const confirmChanges = new ConfirmChangesUseCase({
    conversations,
    preferences,
    companies,
    listLotes,
    catalogue,
    runtime,
  });

  const now1 = winterInstant(2, 12, 10, 0);
  const viewDto = viewDtoOf(DiscoveryView.initial());

  const proposed = (
    await sendMessage.execute(
      { company: initialCompany, actor: { kind: "person", userId: ANA_ID }, now: now1 },
      {
        text: `Muda raio para ${scenario.proposedRadius}`,
        position: 1,
        view: viewDto,
        itemIds: [],
      },
    )
  ).getOrThrow();

  const pendingStep = proposed.message.steps.find((step) => step.confirmation === "pending")!;

  const loaded = await conversations.load(initialCompany.id, ANA_ID, "2026-12-02");
  const storedStep = loaded.messages[0]!.runs[0]!.steps[0]!;

  const claimNow = new Date(now1.getTime() + 1000);
  const claimUntil = new Date(claimNow.getTime() + 60_000);

  expect(
    await conversations.claimRequest({
      companyId: initialCompany.id,
      ownerUserId: ANA_ID,
      usageDay: "2026-12-02",
      now: claimNow,
      until: claimUntil,
    }),
  ).toBe(true);

  expect(
    await conversations.recordAnswer({
      companyId: initialCompany.id,
      ownerUserId: ANA_ID,
      messageId: proposed.message.id,
      claimUntil,
      answer: {
        stepId: pendingStep.id,
        confirmation: "applying",
        outcome: "applied",
        effect: storedStep.effect,
        dataChanges: storedStep.dataChanges ?? [],
      },
    }),
  ).toBe(true);

  await conversations.releaseRequest(initialCompany.id, ANA_ID, claimUntil);

  if (scenario.state === "alreadyWritten") {
    const update = initialCompany
      .updateProfile({ radius: SearchRadius.make(scenario.proposedRadius) })
      .getOrThrow();

    await store.companies().save(update);
  } else if (scenario.state === "changedMeanwhile") {
    const update = initialCompany.updateProfile({ radius: SearchRadius.make(175) }).getOrThrow();

    await store.companies().save(update);
  }

  await preferences.setMode(initialCompany.id, ANA_ID, scenario.modeAtRecovery);

  const recoveryCompany = (await store.companies().get(initialCompany.id)) ?? initialCompany;

  const recovered = await confirmChanges.execute(
    {
      company: recoveryCompany,
      actor: { kind: "person", userId: ANA_ID },
      now: new Date(claimNow.getTime() + 5000),
    },
    { position: 2, view: viewDto, answers: [] },
  );

  expect(recovered.isOk).toBe(true);

  const history = await conversations.history(initialCompany.id, ANA_ID);
  const settledStep = history.messages[0]!.runs[0]!.steps[0]!;
  const finalCompany = (await store.companies().get(initialCompany.id))!;

  expect(settledStep.confirmation).toBe("confirmed");

  if (scenario.state === "alreadyWritten") {
    expect(writes).toEqual([]);
    expect(settledStep.outcome).toBe("applied");
    expect(Number(finalCompany.radius)).toBe(scenario.proposedRadius);
  } else if (scenario.state === "changedMeanwhile") {
    expect(writes).toEqual([]);
    expect(settledStep.outcome).toBe("refused");
    expect(settledStep.reason).toBe("changedMeanwhile");
    expect(Number(finalCompany.radius)).toBe(175);
  } else if (scenario.modeAtRecovery === "off") {
    expect(writes).toEqual([]);
    expect(settledStep.outcome).toBe("refused");
    expect(settledStep.reason).toBe("dataChangesOff");
    expect(Number(finalCompany.radius)).toBe(100);
  } else {
    expect(writes).toEqual([{ kind: "profile", radiusKm: scenario.proposedRadius }]);
    expect(settledStep.outcome).toBe("applied");
    expect(Number(finalCompany.radius)).toBe(scenario.proposedRadius);
  }
}
