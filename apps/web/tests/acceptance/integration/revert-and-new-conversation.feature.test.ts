import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { feature } from "../../../../../features/assistant/revert-and-new-conversation.feature";
import {
  confirmChangesStatusOf,
  ContextItem,
  ConversationPositionConflict,
  DailyRequestLimitReached,
  EditContextItemUseCase,
  NewConversationUseCase,
  RevertUseCase,
  ScriptedAssistantRuntime,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import type {
  AssistantRunOutcome,
  StoredAssistantStep,
  StoredDataChange,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { defaultSearch } from "../../../src/shared/modules/discovery/discovery.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import {
  ANA_ID,
  BRUNO_ID,
  answer,
  askNext,
  type AssistantStore,
  type ConcursoInput,
  DatabaseAssistantStore,
  MemoryAssistantStore,
  type World,
  at10,
  contextFor,
  defaultCompany,
  ensureSeeded,
  getConversationOf,
  listingOf,
  makeCite,
  makeComment,
  makeGetContext,
} from "../../support/assistantWorld.js";
import { ChangeNotPending, companyName, expectNotPending } from "../../support/dataChangesWorld.js";
import { isoDate } from "../../support/tables.js";
import { saveTurnUnderClaim } from "../../support/saveTurnUnderClaim.js";

// High-value acceptance tests binding every @backend scenario of
// features/assistant/revert-and-new-conversation.feature, on both adapter pairs: in-memory, and
// Drizzle on disposable Postgres accessed as cairn_web.
//
// The past requests are written as the panel's request writes them, in one turn each: the context
// items are stored unsent first, and the request that carries them attaches them (`sentIds`); the
// assistant's comments are written in their reply (`added`). The Given steps only declare that
// state; the first When of a person writes it.

const ESCOLA = "Escola Básica de Marrazes";
const PAVILHAO = "Pavilhão Desportivo";

const CONCURSOS: ConcursoInput[] = [
  {
    titulo: ESCOLA,
    texto: `Anúncio público de ${ESCOLA}. Prazo de execução: 90 dias.`,
    entidade: "Município de Leiria",
    publicationDate: isoDate("02/12/2026"),
    distrito: "Leiria",
    concelho: "Leiria",
    freguesia: "União das freguesias de Marrazes e Barosa",
  },
  {
    titulo: PAVILHAO,
    texto: `Anúncio público de ${PAVILHAO}.`,
    entidade: "Município de Leiria",
    publicationDate: isoDate("02/12/2026"),
    distrito: "Leiria",
    concelho: "Leiria",
    freguesia: "União das freguesias de Marrazes e Barosa",
  },
];

/** One past request of a person, with the context items its turn carries. */
type PastRequest = {
  readonly id: string;
  readonly text: string;
  /** Unsent items that the request attaches (a comment or citation the person sent with it). */
  readonly sentIds: string[];
  /** Items the assistant wrote in this request's reply. */
  readonly written: ContextItem[];
  /** The data changes of this request's reply, as stored steps: pending, or already answered. */
  readonly steps: StoredAssistantStep[];
};

/** The past requests of each person, written on the first When of that person. */
type PastOf = { requests: PastRequest[]; pending: ContextItem[]; written: boolean };

const pastOf = new WeakMap<World, Map<string, PastOf>>();

function pastRequestsOf(world: World, owner: string): PastOf {
  const byOwner = pastOf.get(world) ?? new Map<string, PastOf>();

  pastOf.set(world, byOwner);

  const past = byOwner.get(owner) ?? { requests: [], pending: [], written: false };

  byOwner.set(owner, past);

  return past;
}

/** Declares one more past request of the person; its reply is `Resposta ao pedido <n>.` */
function declareRequest(world: World, owner: string, text: string): PastRequest {
  const past = pastRequestsOf(world, owner);
  const request: PastRequest = { id: randomUUID(), text, sentIds: [], written: [], steps: [] };

  past.requests.push(request);

  return request;
}

/** A reply that waits for the person's «Confirmar?» ends awaiting it; any other reply is complete. */
function outcomeOf(request: PastRequest): AssistantRunOutcome {
  return request.steps.some((step) => step.confirmation === "pending")
    ? "awaitingConfirmation"
    : "completed";
}

/** Writes the declared past requests of the person, in order, as the panel's turns would. */
async function writePast(world: World, owner: string) {
  const past = pastRequestsOf(world, owner);

  if (past.written) return;

  past.written = true;

  await ensureSeeded(world);

  const conversations = world.store.conversations();
  const contexts = world.store.contexts();
  const yesterday = winterInstant(1, 12, 10, 0);

  for (const [index, request] of past.requests.entries()) {
    const loaded = await conversations.load(world.company.id, owner, "2026-12-02");

    await saveTurnUnderClaim(conversations, {
      companyId: world.company.id,
      ownerUserId: owner,
      conversationId: loaded.conversationId ?? randomUUID(),
      createConversation: loaded.conversationId === null,
      message: {
        id: request.id,
        position: index + 1,
        kind: "request",
        text: request.text,
        viewAtSend: defaultSearch,
        turnInput: `Pedido do utilizador:\n${request.text}`,
        createdAt: yesterday,
      },
      run: {
        id: randomUUID(),
        position: 1,
        modelMessages: [],
        outcome: outcomeOf(request),
        reply: `Resposta ao pedido ${index + 1}.`,
        createdAt: yesterday,
      },
      steps: request.steps,
      contextItems: { added: request.written, sentIds: request.sentIds },
      usageDay: "2026-12-01",
      claimUntil: yesterday,
    });
  }

  for (const item of past.pending ?? []) await contexts.add(item);
}

/** The lote of a concurso, as the listing gives it: the target a comment refers to. */
async function loteOf(world: World, titulo: string) {
  const list = await listingOf(world);

  const lote = list.groups
    .find((each) => each.titulo === titulo)
    ?.lotes.find((each) => each.numero === 1);

  if (lote === undefined) throw new Error(`The listing has no lote of ${titulo}.`);

  return lote.id;
}

async function concursoIdOf(world: World, titulo: string) {
  const group = (await listingOf(world)).groups.find((each) => each.titulo === titulo);

  if (group === undefined) throw new Error(`The listing has no concurso ${titulo}.`);

  return group.concursoId;
}

/** A comment the person prepares about the lotes of the given concursos: stored unsent, until a request sends it. */
async function prepareComment(
  world: World,
  titulos: readonly string[],
  text: string,
  owner = ANA_ID,
) {
  // Seeded before the lookups run in parallel: each lookup would otherwise seed the world again.
  await ensureSeeded(world);

  const loteIds = await Promise.all(titulos.map((titulo) => loteOf(world, titulo)));

  return (
    await makeComment(world).execute(contextFor(world, owner), { loteIds, text })
  ).getOrThrow();
}

/** The assistant's comment, written in the reply of the given past request. */
function writtenComment(
  world: World,
  request: PastRequest,
  text: string,
  loteId: string,
  owner = ANA_ID,
) {
  const made = ContextItem.comment({
    id: randomUUID(),
    companyId: world.company.id,
    ownerUserId: owner,
    author: "assistant",
    text,
    targets: { kind: "lotes", ids: [loteId] },
    now: winterInstant(1, 12, 10, 0),
  }).getOrThrow();

  return made.writtenIn(request.id);
}

/** The name change of the company, as a data change stores it. */
function nameChange(world: World, novoNome: string): StoredDataChange {
  return {
    entity: "company",
    entityId: world.company.id,
    field: "name",
    oldValue: world.company.name,
    newValue: novoNome,
    label: "Nome",
    from: { text: world.company.name },
    to: { text: novoNome },
  };
}

/** The assistant's name change, stored as a step that waits for the person's «Confirmar?». */
function pendingRename(world: World, request: PastRequest, novoNome: string): StoredAssistantStep {
  return {
    id: randomUUID(),
    position: request.steps.length + 1,
    action: "updateCompanyProfile",
    kind: "data",
    input: { name: novoNome },
    outcome: "awaitingConfirmation",
    effect: "À espera de «Confirmar?».",
    confirmation: "pending",
    dataChanges: [nameChange(world, novoNome)],
  };
}

/** The company as a confirmed change left it: the store holds the name the person confirmed. */
async function applyRename(world: World, novoNome: string) {
  await ensureSeeded(world);

  const renamed = world.company.updateProfile({ name: novoNome });

  if (!renamed.isOk) throw new Error(`Expected the rename to «${novoNome}» to be valid.`);

  await world.store.companies().save(renamed.value);
  world.company = renamed.value.company;
}

async function messagesOf(world: World, owner = ANA_ID) {
  return (await getConversationOf(world).execute(contextFor(world, owner))).getOrThrow().messages;
}

/** What the person reads on each unsent item: a comment's text, a citation's excerpt. */
async function unsentTextsOf(world: World, owner = ANA_ID) {
  return (await world.store.contexts().unsentOf(world.company.id, owner)).map((item) =>
    item.content.kind === "citation" ? item.content.citation.value : item.text,
  );
}

/** Reverts the person's conversation to the message at `position`, as the panel's Reverter does. */
async function revertAt(world: World, position: number, owner = ANA_ID) {
  await writePast(world, owner);

  (
    await new RevertUseCase(world.store.conversations()).execute(contextFor(world, owner), {
      position,
    })
  ).getOrThrow();
}

/** The «Comentado» marks the person sees: the lotes and places that one of their comments refers to. */
async function marksOf(world: World, owner = ANA_ID) {
  return (await makeGetContext(world).execute(contextFor(world, owner))).getOrThrow().marks;
}

async function startNewConversation(world: World, owner = ANA_ID) {
  await writePast(world, owner);

  (
    await new NewConversationUseCase(world.store.conversations()).execute(contextFor(world, owner))
  ).getOrThrow();
}

/** The world of the scenarios: the Lisbon office, the company's concursos and no request yet. */
function worldOf(store: AssistantStore): World {
  return {
    store,
    company: defaultCompany(),
    now: winterInstant(2, 12, 10, 0),
    concursos: CONCURSOS,
    seeded: false,
    runtime: new ScriptedAssistantRuntime(),
    dailyLimit: 20,
    injectionToolResults: [],
    externalRequests: 0,
  };
}

function bind(createStore: () => Promise<AssistantStore>) {
  let store: AssistantStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      (): World => {
        if (store === undefined) throw new Error("Assistant store was not initialized.");

        return worldOf(store);
      },
    )
    .scenario(
      "Reverter devolve ao contexto por enviar os comentários e as citações da mensagem, e apaga os que seguiram com mensagens seguintes",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a conversa da Ana com o assistente já tem 3 pedidos de ontem")((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "compara a Escola e o Pavilhão");
      declareRequest(world, ANA_ID, "e agora?");
    })
    .and(
      "que o pedido 2 «compara a Escola e o Pavilhão» foi enviado com o comentário «Estas interessam, mas a equipa está ocupada até dezembro» sobre a Escola e o Pavilhão e com a citação «Município de Leiria» da Escola",
    )(async (world: World) => {
      const second = pastRequestsOf(world, ANA_ID).requests[1]!;

      const comment = await prepareComment(
        world,
        [ESCOLA, PAVILHAO],
        "Estas interessam, mas a equipa está ocupada até dezembro",
      );

      const citation = (
        await makeCite(world).execute(contextFor(world, ANA_ID), {
          concursoId: await concursoIdOf(world, ESCOLA),
          field: "entidade",
          excerpt: "Município de Leiria",
        })
      ).getOrThrow();

      second.sentIds.push(comment.id, citation.id);
    })
    .and("que o pedido 3 «e agora?» foi enviado com a citação «Prazo de execução: 90 dias»")(
      async (world: World) => {
        const third = pastRequestsOf(world, ANA_ID).requests[2]!;

        const citation = (
          await makeCite(world).execute(contextFor(world, ANA_ID), {
            concursoId: await concursoIdOf(world, ESCOLA),
            field: "texto",
            excerpt: "Prazo de execução: 90 dias",
          })
        ).getOrThrow();

        third.sentIds.push(citation.id);
      },
    )
    .when("a Ana reverte a conversa até ao pedido 2")(async (world: World) => {
      await revertAt(world, 2);
    })
    .then(
      "o comentário «Estas interessam, mas a equipa está ocupada até dezembro» e a citação «Município de Leiria» voltam ao contexto por enviar",
    )(async (world: World) => {
      // state verification
      expect(await unsentTextsOf(world)).toEqual(
        expect.arrayContaining([
          "Estas interessam, mas a equipa está ocupada até dezembro",
          "Município de Leiria",
        ]),
      );
    })
    .and("o comentário continua a referir a Escola e o Pavilhão")(async (world: World) => {
      // state verification
      const unsent = await world.store.contexts().unsentOf(world.company.id, ANA_ID);
      const comment = unsent.find((item) => item.kind === "comment");

      expect(comment?.content.kind === "comment" ? comment.content.targets.ids : []).toEqual(
        expect.arrayContaining([await loteOf(world, ESCOLA), await loteOf(world, PAVILHAO)]),
      );
    })
    .and("a conversa da Ana tem 1 mensagem")(async (world: World) => {
      // state verification
      expect(await messagesOf(world)).toHaveLength(1);
    })
    .but("a citação «Prazo de execução: 90 dias» é apagada")(async (world: World) => {
      const citationId = pastRequestsOf(world, ANA_ID).requests[2]!.sentIds[0]!;

      // state verification
      expect(
        await world.store.contexts().find(world.company.id, ANA_ID, citationId),
      ).toBeUndefined();
    })
    .scenario("Reverter apaga a mensagem escolhida com as respostas e as mensagens seguintes")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que a conversa da Ana com o assistente já tem 4 pedidos de ontem, sendo o pedido 2 «compara a Escola e o Pavilhão»",
    )((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "compara a Escola e o Pavilhão");
      declareRequest(world, ANA_ID, "pedido 3");
      declareRequest(world, ANA_ID, "pedido 4");
    })
    .when("a Ana reverte a conversa até ao pedido 2")(async (world: World) => {
      await revertAt(world, 2);
    })
    .then("a conversa da Ana tem 1 mensagem")(async (world: World) => {
      // state verification
      expect(await messagesOf(world)).toHaveLength(1);
    })
    .and("a conversa da Ana mantém a resposta do assistente ao pedido 1")(async (world: World) => {
      // state verification
      expect((await messagesOf(world))[0]?.reply).toBe("Resposta ao pedido 1.");
    })
    .but("a conversa da Ana não tem as respostas aos pedidos 2 a 4")(async (world: World) => {
      // state verification
      expect(await messagesOf(world)).toHaveLength(1);
    })
    .scenario(
      "Reverter apaga o comentário que o assistente escreveu numa resposta apagada e mantém o que estava por enviar",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a conversa da Ana com o assistente já tem 2 pedidos de ontem")((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "pedido 2");
    })
    .and(
      "que o assistente escreveu na resposta ao pedido 2 o comentário «Prazos da Escola a confirmar» sobre a Escola",
    )(async (world: World) => {
      const second = pastRequestsOf(world, ANA_ID).requests[1]!;

      second.written.push(
        writtenComment(world, second, "Prazos da Escola a confirmar", await loteOf(world, ESCOLA)),
      );
    })
    .and("que a Ana tem por enviar o comentário «Estas interessam» sobre o Pavilhão Desportivo")(
      async (world: World) => {
        await prepareComment(world, [PAVILHAO], "Estas interessam");
      },
    )
    .when("a Ana reverte a conversa até ao pedido 2")(async (world: World) => {
      await revertAt(world, 2);
    })
    .then("o comentário «Prazos da Escola a confirmar» é apagado")(async (world: World) => {
      const written = pastRequestsOf(world, ANA_ID).requests[1]!.written[0]!;

      // state verification
      expect(
        await world.store.contexts().find(world.company.id, ANA_ID, written.id),
      ).toBeUndefined();
    })
    .and("o comentário «Estas interessam» continua por enviar")(async (world: World) => {
      // state verification
      expect(await unsentTextsOf(world)).toContain("Estas interessam");
    })
    .scenario("Reverter mantém o comentário do assistente que a Ana editou antes de reverter")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a conversa da Ana com o assistente já tem 2 pedidos de ontem")((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "pedido 2");
    })
    .and(
      "que o assistente escreveu na resposta ao pedido 2 o comentário «Prazos da Escola a confirmar» sobre a Escola",
    )(async (world: World) => {
      const second = pastRequestsOf(world, ANA_ID).requests[1]!;

      second.written.push(
        writtenComment(world, second, "Prazos da Escola a confirmar", await loteOf(world, ESCOLA)),
      );
    })
    .and("que a Ana editou esse comentário para «Confirmar prazos da Escola com a direção»")(
      async (world: World) => {
        const second = pastRequestsOf(world, ANA_ID).requests[1]!;

        // The reply is stored first, so the edit changes the comment as the store holds it.
        await writePast(world, ANA_ID);

        (
          await new EditContextItemUseCase(world.store.contexts()).execute(
            contextFor(world, ANA_ID),
            { id: second.written[0]!.id, text: "Confirmar prazos da Escola com a direção" },
          )
        ).getOrThrow();
      },
    )
    .when("a Ana reverte a conversa até ao pedido 2")(async (world: World) => {
      await revertAt(world, 2);
    })
    .then("o comentário «Confirmar prazos da Escola com a direção» continua por enviar")(
      async (world: World) => {
        // state verification
        expect(await unsentTextsOf(world)).toContain("Confirmar prazos da Escola com a direção");
      },
    )
    .and("esse comentário deixou de ter «Assistente» como autor")(async (world: World) => {
      // state verification
      const unsent = await world.store.contexts().unsentOf(world.company.id, ANA_ID);

      expect(
        unsent.find((item) => item.text === "Confirmar prazos da Escola com a direção")?.author,
      ).toBe("person");
    })
    .scenario("Reverter não desfaz a alteração de dados feita numa resposta apagada")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a conversa da Ana com o assistente já tem 3 pedidos de ontem")((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "pedido 2");
      declareRequest(world, ANA_ID, "pedido 3");
    })
    .and(
      "que o assistente mudou o nome da empresa para «Empreitadas do Lis» na resposta ao pedido 2, depois de a Ana confirmar a alteração",
    )(async (world: World) => {
      const second = pastRequestsOf(world, ANA_ID).requests[1]!;

      second.steps.push({
        ...pendingRename(world, second, "Empreitadas do Lis"),
        outcome: "applied",
        confirmation: "confirmed",
        effect: "Nome da empresa alterado.",
      });
      await applyRename(world, "Empreitadas do Lis");
    })
    .when("a Ana reverte a conversa até ao pedido 2")(async (world: World) => {
      await revertAt(world, 2);
    })
    .then("o nome da empresa continua «Empreitadas do Lis»")(async (world: World) => {
      // state verification
      expect(await companyName(world)).toBe("Empreitadas do Lis");
    })
    .and("a conversa da Ana tem 1 mensagem")(async (world: World) => {
      // state verification
      expect(await messagesOf(world)).toHaveLength(1);
    })
    .scenario(
      "Reverter uma mensagem com «Confirmar?» pendente apaga a alteração pendente sem alterar dados",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a conversa da Ana com o assistente já tem 2 pedidos de ontem")((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "pedido 2");
    })
    .and(
      "que a resposta ao pedido 2 deixou pendente a alteração do nome da empresa para «Empreitadas do Lis» à espera de «Confirmar?»",
    )((world: World) => {
      const second = pastRequestsOf(world, ANA_ID).requests[1]!;

      second.steps.push(pendingRename(world, second, "Empreitadas do Lis"));
    })
    .when("a Ana reverte a conversa até ao pedido 2")(async (world: World) => {
      await revertAt(world, 2);
    })
    .then("o nome da empresa continua «Prumod de teste»")(async (world: World) => {
      // state verification
      expect(await companyName(world)).toBe("Prumod de teste");
    })
    .and("a conversa da Ana tem 1 mensagem")(async (world: World) => {
      // state verification
      expect(await messagesOf(world)).toHaveLength(1);
    })
    .and("confirmar depois essa alteração pendente é recusado com o código 409")(
      async (world: World) => {
        const [pending] = pastRequestsOf(world, ANA_ID).requests[1]!.steps;

        await answer(world, [pending!.id], true, 2);

        const refusal = expectNotPending(world);

        // result verification
        expect(refusal).toBeInstanceOf(ChangeNotPending);
        expect(confirmChangesStatusOf(refusal)).toBe(409);
      },
    )
    .scenario(
      "Nova conversa mantém o comentário do assistente que ainda não foi enviado, com o autor «Assistente»",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a conversa da Ana com o assistente já tem 2 pedidos de ontem")((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "pedido 2");
    })
    .and(
      "que o assistente escreveu na resposta ao pedido 1 o comentário «Pavilhão com obra em curso» sobre o Pavilhão Desportivo",
    )(async (world: World) => {
      const first = pastRequestsOf(world, ANA_ID).requests[0]!;

      first.written.push(
        writtenComment(world, first, "Pavilhão com obra em curso", await loteOf(world, PAVILHAO)),
      );
    })
    .when("a Ana inicia uma nova conversa")(async (world: World) => {
      await startNewConversation(world);
    })
    .then("a conversa da Ana tem 0 mensagens")(async (world: World) => {
      // state verification
      expect(await messagesOf(world)).toHaveLength(0);
    })
    .and("o contexto por enviar mantém o comentário «Pavilhão com obra em curso»")(
      async (world: World) => {
        // state verification
        expect(await unsentTextsOf(world)).toContain("Pavilhão com obra em curso");
      },
    )
    .and("esse comentário mostra «Assistente» como autor")(async (world: World) => {
      // state verification
      const unsent = await world.store.contexts().unsentOf(world.company.id, ANA_ID);

      expect(unsent.find((item) => item.text === "Pavilhão com obra em curso")?.author).toBe(
        "assistant",
      );
    })
    .scenario(
      "Nova conversa apaga os comentários e as citações enviados, e a marca de comentado que o comentário punha",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a conversa da Ana com o assistente já tem 2 pedidos de ontem")((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "pedido 2");
    })
    .and(
      "que o pedido 1 foi enviado com o comentário «Estas interessam, mas a equipa está ocupada até dezembro» sobre a Escola e com a citação «Município de Leiria» da Escola",
    )(async (world: World) => {
      const first = pastRequestsOf(world, ANA_ID).requests[0]!;

      const comment = await prepareComment(
        world,
        [ESCOLA],
        "Estas interessam, mas a equipa está ocupada até dezembro",
      );

      const citation = (
        await makeCite(world).execute(contextFor(world, ANA_ID), {
          concursoId: await concursoIdOf(world, ESCOLA),
          field: "entidade",
          excerpt: "Município de Leiria",
        })
      ).getOrThrow();

      first.sentIds.push(comment.id, citation.id);
      await writePast(world, ANA_ID);

      // fixture verification: both items went with request 1, and the sent comment marks the lote
      const sent = await world.store.contexts().sentOf(world.company.id, ANA_ID);

      expect(sent.map((item) => item.id).sort()).toEqual([comment.id, citation.id].sort());
      expect((await marksOf(world)).loteIds).toContain(await loteOf(world, ESCOLA));
    })
    .when("a Ana inicia uma nova conversa")(async (world: World) => {
      await startNewConversation(world);
    })
    .then("a Ana não tem comentários nem citações enviados")(async (world: World) => {
      // state verification
      expect(await world.store.contexts().sentOf(world.company.id, ANA_ID)).toEqual([]);
      expect(await unsentTextsOf(world)).toEqual([]);
    })
    .and("o lote 1 de «Escola Básica de Marrazes» deixa de ter a marca de comentado para a Ana")(
      async (world: World) => {
        // The lote is still listed (loteOf fails otherwise), and no comment marks it.
        const escola = await loteOf(world, ESCOLA);

        // state verification
        expect((await marksOf(world)).loteIds).not.toContain(escola);
      },
    )
    .scenario("<ação> não repõe o limite diário de pedidos ao assistente")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que a Ana já fez 20 pedidos ao assistente hoje, sendo o pedido 1 «o que há hoje até 30 km?»",
    )(async (world: World) => {
      declareRequest(world, ANA_ID, "o que há hoje até 30 km?");
      // The request is written first: a write counts its request for its own day, so today's count is set after it.
      await writePast(world, ANA_ID);
      await world.store.setDailyUsage(world.company.id, ANA_ID, "2026-12-02", 20);
    })
    .when("a Ana <ação>")(async (world: World, { rawExample }) => {
      if (rawExample["ação"] === "inicia uma nova conversa") {
        await startNewConversation(world);
      } else {
        await revertAt(world, 1);
      }
    })
    .and("a Ana pergunta ao assistente «e agora?»")(async (world: World) => {
      await askNext(world, "e agora?");
    })
    .then("o assistente responde «Atingiu o limite de pedidos ao assistente por hoje.»")(
      (world: World) => {
        // result verification
        expect(world.lastResult?.isOk).toBe(false);

        if (world.lastResult && !world.lastResult.isOk) {
          expect(world.lastResult.error).toBeInstanceOf(DailyRequestLimitReached);
          expect(world.lastResult.error.message).toBe(
            "Atingiu o limite de pedidos ao assistente por hoje.",
          );
        }
      },
    )
    .and("a conversa da Ana tem 0 mensagens")(async (world: World) => {
      // state verification
      expect(await messagesOf(world)).toHaveLength(0);
    })
    .scenario("A nova conversa da Ana não apaga a conversa do Bruno")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a conversa da Ana com o assistente já tem 2 pedidos de ontem")((world: World) => {
      declareRequest(world, ANA_ID, "pedido 1");
      declareRequest(world, ANA_ID, "pedido 2");
    })
    .and("que a conversa do Bruno com o assistente já tem 3 pedidos de ontem")((world: World) => {
      declareRequest(world, BRUNO_ID, "pedido 1");
      declareRequest(world, BRUNO_ID, "pedido 2");
      declareRequest(world, BRUNO_ID, "pedido 3");
    })
    .when("a Ana inicia uma nova conversa")(async (world: World) => {
      await writePast(world, BRUNO_ID);
      await startNewConversation(world, ANA_ID);
    })
    .then("a conversa da Ana tem 0 mensagens")(async (world: World) => {
      // state verification
      expect(await messagesOf(world, ANA_ID)).toHaveLength(0);
    })
    .and("a conversa do Bruno tem 3 mensagens")(async (world: World) => {
      // state verification
      expect(await messagesOf(world, BRUNO_ID)).toHaveLength(3);
    })
    .run({ includeTags: ["@backend"] });
}

describe("In-memory assistant repositories", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("Drizzle assistant repositories (cairn_web)", () => {
  bind(() => DatabaseAssistantStore.create());
});

// The request claim of Reverter and «Nova conversa» (design «One request at a time per conversation»):
// a send or a confirmation in flight holds the person's conversation, so both actions are refused
// while it does, and each ends its own claim when it finishes, also when its work fails.

const CLAIM_MS = 3 * 60_000;

/** The claim a request takes on the person's conversation at the world's moment. */
function claimOf(world: World, owner: string) {
  return {
    companyId: world.company.id,
    ownerUserId: owner,
    usageDay: "2026-12-02",
    now: world.now,
    until: new Date(world.now.getTime() + CLAIM_MS),
  };
}

/** A request in flight: the claim a send takes first and holds until it saves or releases it. */
async function holdClaim(world: World, owner: string) {
  // setup check: the claim is taken before the action is refused
  expect(await world.store.conversations().claimRequest(claimOf(world, owner))).toBe(true);
}

function bindClaims(createStore: () => Promise<AssistantStore>) {
  let store: AssistantStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  function freshWorld(): World {
    if (store === undefined) throw new Error("Assistant store was not initialized.");

    return worldOf(store);
  }

  async function twoPastRequests(world: World) {
    declareRequest(world, ANA_ID, "pedido 1");
    declareRequest(world, ANA_ID, "pedido 2");
    await writePast(world, ANA_ID);
  }

  it("Reverter is refused while a request holds the conversation, and deletes nothing", async () => {
    const world = freshWorld();

    await twoPastRequests(world);
    await holdClaim(world, ANA_ID);

    const result = await new RevertUseCase(world.store.conversations()).execute(
      contextFor(world, ANA_ID),
      { position: 2 },
    );

    // result verification: the page is told that the conversation changed
    if (result.isOk) throw new Error("A refused action returned ok.");

    expect(result.error).toBeInstanceOf(ConversationPositionConflict);

    // state verification: no message is deleted
    expect(await messagesOf(world, ANA_ID)).toHaveLength(2);
  });

  it("«Nova conversa» is refused while a request holds the conversation, and deletes nothing", async () => {
    const world = freshWorld();

    await twoPastRequests(world);
    await holdClaim(world, ANA_ID);

    const result = await new NewConversationUseCase(world.store.conversations()).execute(
      contextFor(world, ANA_ID),
    );

    // result verification: the page is told that the conversation changed
    if (result.isOk) throw new Error("A refused action returned ok.");

    expect(result.error).toBeInstanceOf(ConversationPositionConflict);

    // state verification: the conversation is kept
    expect(await messagesOf(world, ANA_ID)).toHaveLength(2);
  });

  it("Reverter ends its own claim, so a later request can take the conversation", async () => {
    const world = freshWorld();

    await twoPastRequests(world);

    (
      await new RevertUseCase(world.store.conversations()).execute(contextFor(world, ANA_ID), {
        position: 2,
      })
    ).getOrThrow();

    // state verification: a later request takes the free claim
    expect(await world.store.conversations().claimRequest(claimOf(world, ANA_ID))).toBe(true);
  });

  it("«Nova conversa» ends its own claim, so a later request can take the conversation", async () => {
    const world = freshWorld();

    await twoPastRequests(world);

    (
      await new NewConversationUseCase(world.store.conversations()).execute(
        contextFor(world, ANA_ID),
      )
    ).getOrThrow();

    // state verification: a later request takes the free claim
    expect(await world.store.conversations().claimRequest(claimOf(world, ANA_ID))).toBe(true);
  });

  it("Reverter ends its claim when its work fails, and deletes nothing", async () => {
    const world = freshWorld();

    await twoPastRequests(world);

    const repo = world.store.conversations();

    const failure = vi
      .spyOn(repo, "discardFrom")
      .mockRejectedValueOnce(new Error("the database failed"));

    await expect(
      new RevertUseCase(repo).execute(contextFor(world, ANA_ID), { position: 2 }),
    ).rejects.toThrow("the database failed");

    failure.mockRestore();

    // state verification: the claim is free again, and no message is deleted
    expect(await world.store.conversations().claimRequest(claimOf(world, ANA_ID))).toBe(true);
    expect(await messagesOf(world, ANA_ID)).toHaveLength(2);
  });

  it("«Nova conversa» ends its claim when its work fails, and deletes nothing", async () => {
    const world = freshWorld();

    await twoPastRequests(world);

    const repo = world.store.conversations();

    const failure = vi
      .spyOn(repo, "discardConversation")
      .mockRejectedValueOnce(new Error("the database failed"));

    await expect(
      new NewConversationUseCase(repo).execute(contextFor(world, ANA_ID)),
    ).rejects.toThrow("the database failed");

    failure.mockRestore();

    // state verification: the claim is free again, and the conversation is kept
    expect(await world.store.conversations().claimRequest(claimOf(world, ANA_ID))).toBe(true);
    expect(await messagesOf(world, ANA_ID)).toHaveLength(2);
  });
}

describe("In-memory assistant repositories: the request claim", () => {
  bindClaims(async () => new MemoryAssistantStore());
});

describe("Drizzle assistant repositories (cairn_web): the request claim", () => {
  bindClaims(() => DatabaseAssistantStore.create());
});
