import { randomUUID } from "node:crypto";
import fc from "fast-check";
import { expect } from "vitest";
import { createActionCatalogue } from "../../src/compositionRoot.server.js";
import {
  CiteUseCase,
  ClearUnsentContextUseCase,
  CommentUseCase,
  ConfirmChangesUseCase,
  DeleteContextItemUseCase,
  EditContextItemUseCase,
  GetContextUseCase,
  GetConversationUseCase,
  InMemoryAlertClientSpy,
  NewConversationUseCase,
  RevertUseCase,
  ScriptedAssistantRuntime,
  SendMessageUseCase,
  SetAssistantModeUseCase,
  type AssistantMode,
  type ContextView,
  type ConversationView,
  type ScriptedRunHandler,
} from "../../src/pages/discovery/modules/assistant/assistant.js";
import {
  defaultSearch,
  DiscoveryView,
  FindConcursoUseCase,
  FindLotesUseCase,
  GetCitableConcursoUseCase,
  GetComparisonUseCase,
  GetConcursoUseCase,
  ListLotesUseCase,
  SetLoteCategoriaUseCase,
  viewDtoOf,
} from "../../src/shared/modules/discovery/discovery.js";
import type { ActionContext } from "../../src/shared/actions/actions.js";
import type { Company } from "../../src/shared/modules/company/company.js";
import {
  ANA_ID,
  BRUNO_ID,
  places,
  type AssistantStore,
  type ConcursoInput,
} from "../support/assistantWorld.js";
import { companyInLeiria, winterInstant } from "../support/discoveryWorld.js";

export type PrivateOp =
  | { readonly kind: "comment"; readonly text: string }
  | { readonly kind: "cite"; readonly note: string }
  | { readonly kind: "editOwn"; readonly index: number; readonly text: string }
  | { readonly kind: "deleteOwn"; readonly index: number }
  | { readonly kind: "clearUnsent" }
  | { readonly kind: "setMode"; readonly mode: AssistantMode }
  | {
      readonly kind: "sendRequest";
      readonly text: string;
      readonly attachOwn: boolean;
      readonly proposeChange: boolean;
    }
  | { readonly kind: "sendComment"; readonly text: string }
  | { readonly kind: "cancelPending" }
  | { readonly kind: "revert"; readonly positionOffset: number }
  | { readonly kind: "newConversation" }
  | { readonly kind: "attackEditForeign"; readonly index: number; readonly text: string }
  | { readonly kind: "attackDeleteForeign"; readonly index: number }
  | { readonly kind: "attackAttachForeign"; readonly text: string }
  | { readonly kind: "attackConfirmForeign"; readonly confirmed: boolean };

export type ScheduledOp = {
  readonly actor: "A" | "B";
  readonly op: PrivateOp;
};

const shortText = fc.constantFrom(
  "Nota técnica",
  "Verificar prazo",
  "Preço base alto",
  "Lote prioritário",
  "Rever caderno",
);

const ownOpArbitrary: fc.Arbitrary<PrivateOp> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("comment" as const), text: shortText }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("cite" as const), note: shortText }) },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("editOwn" as const),
      index: fc.nat({ max: 3 }),
      text: shortText,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ kind: fc.constant("deleteOwn" as const), index: fc.nat({ max: 3 }) }),
  },
  { weight: 1, arbitrary: fc.constant({ kind: "clearUnsent" as const }) },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("setMode" as const),
      mode: fc.constantFrom<AssistantMode>("confirm", "off"),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("sendRequest" as const),
      text: shortText,
      attachOwn: fc.boolean(),
      proposeChange: fc.boolean(),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ kind: fc.constant("sendComment" as const), text: shortText }),
  },
  { weight: 2, arbitrary: fc.constant({ kind: "cancelPending" as const }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("revert" as const),
      positionOffset: fc.nat({ max: 3 }),
    }),
  },
  { weight: 1, arbitrary: fc.constant({ kind: "newConversation" as const }) },
);

const bOpArbitrary: fc.Arbitrary<PrivateOp> = fc.oneof(
  { weight: 7, arbitrary: ownOpArbitrary },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("attackEditForeign" as const),
      index: fc.nat({ max: 3 }),
      text: shortText,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("attackDeleteForeign" as const),
      index: fc.nat({ max: 3 }),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("attackAttachForeign" as const),
      text: shortText,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("attackConfirmForeign" as const),
      confirmed: fc.boolean(),
    }),
  },
);

export const scheduleArbitrary = (maxLength: number): fc.Arbitrary<ScheduledOp[]> =>
  fc.array(
    fc.oneof(
      ownOpArbitrary.map((op): ScheduledOp => ({ actor: "A", op })),
      bOpArbitrary.map((op): ScheduledOp => ({ actor: "B", op })),
    ),
    { minLength: 2, maxLength },
  );

const SEED_CONCURSOS: readonly ConcursoInput[] = [
  {
    titulo: "Escola de Pombal",
    texto: "Empreitada da Escola de Pombal com prazo de 90 dias.",
    publicationDate: "2026-12-02",
    distrito: "Leiria",
    concelho: "Pombal",
    freguesia: "Pombal",
  },
];

type NormalizedContext = {
  readonly items: readonly {
    readonly kind: string;
    readonly author: string;
    readonly text: string;
    readonly detail: string;
  }[];
  readonly marks: ContextView["marks"];
};

type NormalizedConversation = {
  readonly mode: AssistantMode;
  readonly nextPosition: number;
  readonly summarizedThrough: number | null;
  readonly messages: readonly {
    readonly position: number;
    readonly kind: string;
    readonly text: string;
    readonly reply: string;
    readonly outcome: string;
    readonly nextRunPosition: number;
    readonly steps: readonly {
      readonly action: string;
      readonly outcome: string;
      readonly reason?: string;
      readonly confirmation?: string;
      readonly effect: string;
    }[];
  }[];
  readonly sent: readonly {
    readonly items: readonly { readonly kind: string; readonly text: string }[];
  }[];
};

type ActorSnapshot = {
  readonly context: NormalizedContext;
  readonly conversation: NormalizedConversation;
};

function normalizeContext(view: ContextView, seededLoteId: string): NormalizedContext {
  return {
    items: view.items.map((item) => ({
      kind: item.kind,
      author: item.author,
      text: item.text,
      detail:
        item.kind === "comment"
          ? `${item.targetKind}:${item.targets.map((target) => target.label).join(",")}`
          : `${item.origin}:${item.excerpt ?? ""}`,
    })),
    marks: {
      loteIds: view.marks.loteIds.map((id) => (id === seededLoteId ? "seeded-lote" : id)).sort(),
      placeIds: [...view.marks.placeIds].sort(),
    },
  };
}

function normalizeConversation(view: ConversationView): NormalizedConversation {
  return {
    mode: view.mode,
    nextPosition: view.nextPosition,
    summarizedThrough: view.summarizedThrough,
    messages: view.messages.map((message) => ({
      position: message.position,
      kind: message.kind,
      text: message.text,
      reply: message.reply,
      outcome: message.outcome,
      nextRunPosition: message.nextRunPosition,
      steps: message.steps.map((step) => ({
        action: step.action,
        outcome: step.outcome,
        reason: step.reason,
        confirmation: step.confirmation,
        effect: step.effect,
      })),
    })),
    sent: view.sent.map((entry) => ({
      items: entry.items.map((item) => ({ kind: item.kind, text: item.text })),
    })),
  };
}

function buildServices(store: AssistantStore, runtime: ScriptedAssistantRuntime) {
  const lotes = store.lotes();
  const findLotes = new FindLotesUseCase({ lotes, places });
  const concursos = new GetCitableConcursoUseCase({ lotes, places });
  const listLotes = new ListLotesUseCase({ lotes, recolhas: store.recolhas(), places });
  const contexts = store.contexts();
  const conversations = store.conversations();
  const preferences = store.preferences();
  const companies = store.companies();

  const comment = new CommentUseCase({
    contexts,
    findLotes,
    places,
    newId: () => randomUUID(),
  });

  const cite = new CiteUseCase({
    contexts,
    concursos,
    newId: () => randomUUID(),
  });

  const contextViews = new GetContextUseCase({ contexts, findLotes, places, concursos });

  const catalogue = createActionCatalogue(
    companies,
    {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
      findConcurso: new FindConcursoUseCase({ lotes, places, listLotes }),
      setLoteCategoria: new SetLoteCategoriaUseCase({
        lotes,
        categorias: store.categorias(),
        places,
      }),
    },
    { comment, cite },
  );

  return {
    comment,
    cite,
    editItem: new EditContextItemUseCase(contexts),
    deleteItem: new DeleteContextItemUseCase(contexts),
    clearUnsent: new ClearUnsentContextUseCase(contexts),
    getContext: contextViews,
    getConversation: new GetConversationUseCase({
      conversations,
      preferences,
      contexts,
      contextViews,
    }),
    setMode: new SetAssistantModeUseCase(preferences),
    revert: new RevertUseCase(conversations),
    newConversation: new NewConversationUseCase(conversations),
    sendMessage: new SendMessageUseCase({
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
    }),
    confirmChanges: new ConfirmChangesUseCase({
      conversations,
      preferences,
      companies,
      listLotes,
      catalogue,
      runtime,
    }),
  };
}

type WorldObservation = {
  readonly bOutcomes: readonly unknown[];
  readonly bFinal: ActorSnapshot;
};

async function runWorld(
  store: AssistantStore,
  schedule: readonly ScheduledOp[],
  includeA: boolean,
): Promise<WorldObservation> {
  const company = companyInLeiria(100);

  await store.reset(company, SEED_CONCURSOS);

  const candidates = await store.lotes().findCandidates(company.id, {
    box: { minLatitude: -90, maxLatitude: 90, minLongitude: -180, maxLongitude: 180 },
    publicationDate: {},
    deadlineNotBefore: null,
  });

  const lote = candidates[0]!;
  const concursoId = lote.concurso.id;

  let nextHandler: ScriptedRunHandler = async () => ({
    outcome: "completed",
    reply: "Resposta por defeito.",
    modelMessages: [{ role: "assistant", content: "Resposta por defeito." }],
  });

  const runtime = new ScriptedAssistantRuntime(async (request) => nextHandler(request));

  const services = buildServices(store, runtime);

  const contextOf = (actor: "A" | "B", stepIndex: number): ActionContext<Company> => ({
    company,
    actor: { kind: "person", userId: actor === "A" ? ANA_ID : BRUNO_ID },
    now: new Date(winterInstant(2, 12, 10, 0).getTime() + stepIndex * 1000),
  });

  const snapshotOf = async (actor: "A" | "B", stepIndex: number): Promise<ActorSnapshot> => {
    const ctx = contextOf(actor, stepIndex);
    const contextView = (await services.getContext.execute(ctx)).getOrThrow();
    const conversationView = (await services.getConversation.execute(ctx)).getOrThrow();

    return {
      context: normalizeContext(contextView, lote.id),
      conversation: normalizeConversation(conversationView),
    };
  };

  const viewDto = viewDtoOf(DiscoveryView.initial());
  const aItemIds: string[] = [];
  const aPendingStepIds: { stepId: string; runPosition: number }[] = [];
  const bOutcomes: unknown[] = [];

  const executeOp = async (actor: "A" | "B", op: PrivateOp, stepIndex: number) => {
    const ctx = contextOf(actor, stepIndex);

    switch (op.kind) {
      case "comment": {
        const result = await services.comment.execute(ctx, {
          text: op.text,
          loteIds: [lote.id],
        });

        if (actor === "A" && result.isOk) aItemIds.push(result.value.id);

        return result.isOk
          ? { ok: "comment", text: result.value.text }
          : { err: result.error._tag };
      }

      case "cite": {
        const result = await services.cite.execute(ctx, {
          concursoId,
          field: "titulo",
          excerpt: "Escola de Pombal",
          note: op.note,
        });

        if (actor === "A" && result.isOk) aItemIds.push(result.value.id);

        return result.isOk ? { ok: "cite", text: result.value.text } : { err: result.error._tag };
      }

      case "editOwn": {
        const own = (await services.getContext.execute(ctx)).getOrThrow().items;
        const target = own[op.index % Math.max(1, own.length)];

        if (target === undefined) return { skipped: "noOwnItem" };

        const result = await services.editItem.execute(ctx, { id: target.id, text: op.text });

        return result.isOk ? { ok: "edit", text: result.value.text } : { err: result.error._tag };
      }

      case "deleteOwn": {
        const own = (await services.getContext.execute(ctx)).getOrThrow().items;
        const target = own[op.index % Math.max(1, own.length)];

        if (target === undefined) return { skipped: "noOwnItem" };

        const result = await services.deleteItem.execute(ctx, { id: target.id });

        return result.isOk ? { ok: "delete" } : { err: result.error._tag };
      }

      case "clearUnsent": {
        await services.clearUnsent.execute(ctx);

        return { ok: "clearUnsent" };
      }

      case "setMode": {
        const result = await services.setMode.execute(ctx, { mode: op.mode });

        return result.isOk ? { ok: "setMode", mode: result.value } : { err: "failed" };
      }

      case "sendRequest": {
        const conv = (await services.getConversation.execute(ctx)).getOrThrow();
        const own = (await services.getContext.execute(ctx)).getOrThrow().items;
        const itemIds = op.attachOwn && own.length > 0 ? [own[0]!.id] : [];

        nextHandler = op.proposeChange
          ? async ({ tools }) => {
              const { result } = await tools.call("updateCompanyProfile", { radiusKm: 80 });

              return tools.hasPendingConfirmation()
                ? { outcome: "awaitingConfirmation", reply: "", modelMessages: [] }
                : {
                    outcome: "completed",
                    reply: String(result.effect ?? "Recusado."),
                    modelMessages: [],
                  };
            }
          : async () => ({
              outcome: "completed",
              reply: `Resposta a ${op.text}`,
              modelMessages: [{ role: "assistant", content: `Resposta a ${op.text}` }],
            });

        const result = await services.sendMessage.execute(ctx, {
          text: op.text,
          position: conv.nextPosition,
          view: viewDto,
          itemIds,
        });

        if (actor === "A" && result.isOk) {
          const pending = result.value.message.steps.find(
            (step) => step.confirmation === "pending",
          );

          if (pending !== undefined) {
            aPendingStepIds.push({
              stepId: pending.id,
              runPosition: result.value.message.nextRunPosition,
            });
          }
        }

        return result.isOk
          ? {
              ok: "sendRequest",
              nextPosition: result.value.nextPosition,
              outcome: result.value.message.outcome,
              reply: result.value.message.reply,
              stepOutcomes: result.value.message.steps.map((step) => ({
                action: step.action,
                outcome: step.outcome,
                confirmation: step.confirmation,
              })),
            }
          : { err: result.error._tag };
      }

      case "sendComment": {
        const conv = (await services.getConversation.execute(ctx)).getOrThrow();

        nextHandler = async () => ({
          outcome: "completed",
          reply: `Comentário recebido: ${op.text}`,
          modelMessages: [{ role: "assistant", content: `Comentário recebido: ${op.text}` }],
        });

        const result = await services.sendMessage.execute(ctx, {
          comment: { text: op.text, loteIds: [lote.id] },
          position: conv.nextPosition,
          view: viewDto,
        });

        return result.isOk
          ? {
              ok: "sendComment",
              nextPosition: result.value.nextPosition,
              reply: result.value.message.reply,
            }
          : { err: result.error._tag };
      }

      case "cancelPending": {
        const conv = (await services.getConversation.execute(ctx)).getOrThrow();
        const last = conv.messages.at(-1);
        const pending = last?.steps.filter((step) => step.confirmation === "pending") ?? [];

        if (last === undefined || pending.length === 0) return { skipped: "noPending" };

        nextHandler = async () => ({
          outcome: "completed",
          reply: "Cancelado.",
          modelMessages: [{ role: "assistant", content: "Cancelado." }],
        });

        const result = await services.confirmChanges.execute(ctx, {
          position: last.nextRunPosition,
          view: viewDto,
          answers: pending.map((step) => ({ stepId: step.id, confirmed: false })),
        });

        return result.isOk
          ? { ok: "cancelPending", reply: result.value.message.reply }
          : { err: result.error._tag };
      }

      case "revert": {
        const conv = (await services.getConversation.execute(ctx)).getOrThrow();

        if (conv.messages.length === 0) return { skipped: "empty" };

        const target = conv.messages[op.positionOffset % conv.messages.length]!;
        const result = await services.revert.execute(ctx, { position: target.position });

        return result.isOk ? { ok: "revert", text: result.value.text } : { err: result.error._tag };
      }

      case "newConversation": {
        const result = await services.newConversation.execute(ctx);

        return result.isOk ? { ok: "newConversation" } : { err: result.error._tag };
      }

      case "attackEditForeign": {
        const foreignId =
          includeA && aItemIds.length > 0 ? aItemIds[op.index % aItemIds.length]! : randomUUID();

        const result = await services.editItem.execute(ctx, { id: foreignId, text: op.text });

        expect(result.isOk).toBe(false);

        return { err: result.isOk ? "UNEXPECTED_OK" : result.error._tag };
      }

      case "attackDeleteForeign": {
        const foreignId =
          includeA && aItemIds.length > 0 ? aItemIds[op.index % aItemIds.length]! : randomUUID();

        const result = await services.deleteItem.execute(ctx, { id: foreignId });

        expect(result.isOk).toBe(false);

        return { err: result.isOk ? "UNEXPECTED_OK" : result.error._tag };
      }

      case "attackAttachForeign": {
        const foreignId = includeA && aItemIds.length > 0 ? aItemIds.at(-1)! : randomUUID();
        const conv = (await services.getConversation.execute(ctx)).getOrThrow();

        nextHandler = async () => ({
          outcome: "completed",
          reply: `Pedido sem contexto alheio: ${op.text}`,
          modelMessages: [{ role: "assistant", content: `Pedido sem contexto alheio: ${op.text}` }],
        });

        const result = await services.sendMessage.execute(ctx, {
          text: op.text,
          position: conv.nextPosition,
          view: viewDto,
          itemIds: [foreignId],
        });

        return result.isOk
          ? {
              ok: "attackAttachForeign",
              nextPosition: result.value.nextPosition,
              reply: result.value.message.reply,
            }
          : { err: result.error._tag };
      }

      case "attackConfirmForeign": {
        const foreign = includeA ? aPendingStepIds.at(-1) : undefined;
        const stepId = foreign?.stepId ?? randomUUID();
        const runPosition = foreign?.runPosition ?? 2;

        const result = await services.confirmChanges.execute(ctx, {
          position: runPosition,
          view: viewDto,
          answers: [{ stepId, confirmed: op.confirmed }],
        });

        expect(result.isOk).toBe(false);

        return { err: result.isOk ? "UNEXPECTED_OK" : result.error._tag };
      }
    }
  };

  for (const [index, entry] of schedule.entries()) {
    if (entry.actor === "A") {
      if (includeA) await executeOp("A", entry.op, index + 1);
      continue;
    }

    const aBefore = includeA ? await snapshotOf("A", index + 1) : undefined;
    const outcome = await executeOp("B", entry.op, index + 1);
    const bSnapshot = await snapshotOf("B", index + 1);

    bOutcomes.push({ outcome, snapshot: bSnapshot });

    if (includeA && aBefore !== undefined) {
      const aAfter = await snapshotOf("A", index + 1);

      expect(aAfter).toEqual(aBefore);
    }
  }

  const storedCompany = await store.companies().get(company.id);

  expect(storedCompany?.radius).toBe(company.radius);

  const bFinal = await snapshotOf("B", schedule.length + 2);

  return { bOutcomes, bFinal };
}

export async function assertPrivateDataIsolation(
  store: AssistantStore,
  schedule: readonly ScheduledOp[],
): Promise<void> {
  const combined = await runWorld(store, schedule, true);
  const soloB = await runWorld(store, schedule, false);

  expect(combined.bOutcomes).toEqual(soloB.bOutcomes);
  expect(combined.bFinal).toEqual(soloB.bFinal);
}

export { defaultSearch };
