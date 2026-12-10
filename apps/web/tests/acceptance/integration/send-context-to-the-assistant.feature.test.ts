import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/assistant/send-context-to-the-assistant.feature";
import {
  CiteUseCase,
  CommentUseCase,
  EditContextItemUseCase,
  ModelInput,
  ScriptedAssistantRuntime,
  type AssistantRunOutput,
  type ContextItemRepository,
  type SendMessageOutcome,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DiscoveryView,
  FindLotesUseCase,
  GetCitableConcursoUseCase,
  defaultSearch,
  viewDtoOf,
} from "../../../src/shared/modules/discovery/discovery.js";
import type { Step } from "../../../src/shared/actions/actions.js";
import { createActionCatalogue } from "../../../src/compositionRoot.server.js";
import { Company, SearchRadius } from "../../../src/shared/modules/company/company.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import { placeIdOf } from "../../support/places.js";
import { isoDate } from "../../support/tables.js";
import {
  ANA_ID,
  DatabaseAssistantStore,
  MemoryAssistantStore,
  makeGetContext,
  makeListLotes,
  makeSendUseCase,
  places,
  type AssistantStore,
  type Rows,
  type World,
  at10,
  contextFor,
  defaultCompany,
  ensureSeeded,
} from "../../support/assistantWorld.js";
import { ContextViewModel } from "../../../src/pages/discovery/viewModels/context.viewModel.js";

// High-value acceptance tests binding the @backend scenarios of
// features/assistant/send-context-to-the-assistant.feature on both ContextItemRepository and
// ConversationRepository adapters: in-memory, and Drizzle on disposable Postgres accessed as
// cairn_web. The browser suite binds the scenarios without the @backend tag.

const MARRAZES = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const ESCOLA = "Escola Básica de Marrazes";
const PAVILHAO = "Pavilhão Desportivo";
const MOINHO = "Requalificação do Moinho";

type SendWorld = World & {
  step?: Step;
  lastResult?: SendMessageOutcome;
  /** The lote the page selects when the request is sent (the view's selection). */
  selectedLote?: string;
  /** The place the page selects when the request is sent (the view's place selection). */
  selectedPlace?: string;
};

function addConcursos(world: SendWorld, titulos: readonly string[]) {
  for (const titulo of titulos) {
    world.concursos.push({
      titulo,
      texto: `Anúncio público de ${titulo}.`,
      entidade: "Município de Leiria",
      publicationDate: isoDate("02/12/2026"),
      ...MARRAZES,
    });
  }
}

/** The runtime that answered the request: the scenario's own, when it set one. */
function scriptedOf(world: SendWorld): ScriptedAssistantRuntime {
  return world.customRuntime instanceof ScriptedAssistantRuntime
    ? world.customRuntime
    : world.runtime;
}

/** The turn input of the last model call: its turn block, sent context and request. */
function lastTurnInput(world: SendWorld): string {
  const turn = scriptedOf(world)
    .calls.at(-1)
    ?.messages.findLast((message) => message.role === "user");

  if (turn === undefined || turn.role !== "user") throw new Error("The model was not called.");

  return turn.content;
}

/** The part of a turn input between two markers: the turn block, or the sent context. */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);

  return from === -1 || to === -1 ? "" : text.slice(from, to + end.length);
}

/**
 * Everything the model received in the last run, except what it reads rather than is told: the
 * tool results and the turn block's «Resumo da listagem atual» line, which names every listed lote
 * with its id, the selected one included. The instructions and the rest of every message stay, so
 * the selection can be in none of them (decision #279-1).
 */
function wholeInputOf(world: SendWorld): string {
  const call = scriptedOf(world).calls.at(-1);

  if (call === undefined) throw new Error("The model was not called.");

  const withoutListing = (text: string) =>
    text
      .split("\n")
      .filter((line) => !line.startsWith("Resumo da listagem atual:"))
      .join("\n");

  return JSON.stringify({
    instructions: call.instructions,
    messages: call.messages.flatMap((message) =>
      message.role === "tool" ? [] : [{ ...message, content: withoutListing(message.content) }],
    ),
  });
}

function sentContextOf(world: SendWorld): string {
  return between(lastTurnInput(world), ModelInput.SENT_CONTEXT_START, ModelInput.SENT_CONTEXT_END);
}

async function loteIdOf(world: SendWorld, titulo: string, numero = 1) {
  await ensureSeeded(world);

  const list = (
    await makeListLotes(world).execute({ company: world.company, now: world.now }, defaultSearch)
  ).getOrThrow();

  const lote = list.groups
    .find((group) => group.titulo === titulo)
    ?.lotes.find((each) => each.numero === numero);

  if (lote === undefined) throw new Error(`The listing has no lote ${numero} of «${titulo}».`);

  return lote.id;
}

async function concursoIdOf(world: SendWorld, titulo: string) {
  await ensureSeeded(world);

  const list = (
    await makeListLotes(world).execute({ company: world.company, now: world.now }, defaultSearch)
  ).getOrThrow();

  const group = list.groups.find((each) => each.titulo === titulo);

  if (group === undefined) throw new Error(`The listing has no concurso «${titulo}».`);

  return group.concursoId;
}

function contextsOf(world: SendWorld): ContextItemRepository {
  return world.store.contexts();
}

/** The catalogue with the comment and citation actions, over the world's stores, as the composition builds it. */
function services(world: SendWorld) {
  const contexts = world.store.contexts();
  const findLotes = new FindLotesUseCase({ lotes: world.store.lotes(), places });
  const comment = new CommentUseCase({ contexts, findLotes, places, newId: randomUUID });
  const concursos = new GetCitableConcursoUseCase({ lotes: world.store.lotes(), places });
  const cite = new CiteUseCase({ contexts, concursos, newId: randomUUID });

  return {
    catalogue: createActionCatalogue(world.store.companies(), undefined, { comment, cite }),
  };
}

async function unsentOf(world: SendWorld, userId = ANA_ID) {
  await ensureSeeded(world);

  return contextsOf(world).unsentOf(world.company.id, userId);
}

async function commentAs(
  world: SendWorld,
  titulos: readonly string[],
  text: string,
  userId = ANA_ID,
) {
  await ensureSeeded(world);

  const loteIds = await Promise.all(titulos.map((titulo) => loteIdOf(world, titulo)));

  world.step = await services(world).catalogue.execute("comment", contextFor(world, userId), {
    loteIds,
    text,
  });
}

async function citeEntidade(world: SendWorld, titulo: string, excerpt: string) {
  await ensureSeeded(world);

  const concursoId = await concursoIdOf(world, titulo);

  world.step = await services(world).catalogue.execute("cite", contextFor(world), {
    concursoId,
    field: "entidade",
    excerpt,
  });
}

/**
 * The person sends a request as the panel does: with the unsent items the person sees, the view
 * that shows the page's selection, and the next position of the conversation.
 */
async function ask(
  world: SendWorld,
  text: string,
  attached: "all" | readonly string[] = [],
  selection: readonly string[] = [],
  selectedPlaces: readonly string[] = [],
) {
  await ensureSeeded(world);

  const loaded = await world.store.conversations().load(world.company.id, ANA_ID, "2026-12-02");
  const unsent = await unsentOf(world);
  const itemIds = attached === "all" ? unsent.map((item) => item.id) : attached;

  world.lastResult = await makeSendUseCase(world).execute(contextFor(world), {
    text,
    itemIds: [...itemIds],
    view: viewDtoOf(
      DiscoveryView.of(defaultSearch, { loteIds: [...selection], placeIds: [...selectedPlaces] }),
    ),
    position: loaded.nextPosition,
  });
}

/** The model's reply to the request, as the scripted runtime writes it. */
function repliedTo(reply: string): AssistantRunOutput {
  return {
    outcome: "completed",
    reply,
    modelMessages: [{ role: "assistant", content: reply }],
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

  const concursosOf = (world: SendWorld, { table }: { table: Rows }) => {
    addConcursos(
      world,
      table.map((row) => row["concurso"]!),
    );

    return ensureSeeded(world);
  };

  const concursoOf = (titulo: string) => (world: SendWorld) => {
    addConcursos(world, [titulo]);

    return ensureSeeded(world);
  };

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      (): SendWorld => {
        if (store === undefined) throw new Error("Assistant store was not initialized.");

        return {
          store,
          company: defaultCompany(),
          now: winterInstant(2, 12, 10, 0),
          concursos: [],
          seeded: false,
          runtime: new ScriptedAssistantRuntime(),
          dailyLimit: 20,
          injectionToolResults: [],
          externalRequests: 0,
        };
      },
    )
    .scenario(
      "Um pedido leva os comentários e as citações por enviar, e não os lotes apenas selecionados",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(concursosOf)
    .and(
      "que a Ana tem o comentário «Estas interessam, mas a equipa está ocupada até dezembro» sobre o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo»",
    )((world: SendWorld) =>
      commentAs(
        world,
        [ESCOLA, PAVILHAO],
        "Estas interessam, mas a equipa está ocupada até dezembro",
      ),
    )
    .and(
      "que a Ana tem a citação «Município de Leiria» do campo «entidade adjudicante» de «Escola Básica de Marrazes» por enviar",
    )(async (world: SendWorld) => {
      await citeEntidade(world, ESCOLA, "Município de Leiria");

      // fixture verification: the citation was stored
      expect({ outcome: world.step?.outcome, reason: world.step?.reason }).toEqual({
        outcome: "applied",
        reason: undefined,
      });
    })
    .and("que a seleção de lotes atual tem o lote 1 de «Requalificação do Moinho»")(
      async (world: SendWorld) => {
        world.selectedLote = await loteIdOf(world, MOINHO);
      },
    )
    .and("que a seleção de locais atual tem o concelho de Leiria")((world: SendWorld) => {
      world.selectedPlace = placeIdOf("concelho de Leiria");
    })
    .when("a Ana pergunta ao assistente «resume o que comentei»")(async (world: SendWorld) => {
      await ask(
        world,
        "resume o que comentei",
        "all",
        world.selectedLote ? [world.selectedLote] : [],
        world.selectedPlace ? [world.selectedPlace] : [],
      );
    })
    .then(
      "o modelo do assistente recebe o comentário «Estas interessam, mas a equipa está ocupada até dezembro» no bloco de contexto enviado",
    )((world: SendWorld) => {
      // communication verification
      expect(sentContextOf(world)).toContain(
        "Estas interessam, mas a equipa está ocupada até dezembro",
      );
    })
    .and(
      "o modelo do assistente recebe a citação «Município de Leiria» no bloco de contexto enviado",
    )((world: SendWorld) => {
      // communication verification
      expect(sentContextOf(world)).toContain("Município de Leiria");
    })
    .but(
      "o modelo do assistente não recebe a seleção de lotes nem a de locais em nenhuma mensagem da sua entrada",
    )((world: SendWorld) => {
      // fixture verification: both selections were really sent with the request
      expect(world.selectedLote).toBeDefined();
      expect(world.selectedPlace).toBeDefined();

      // communication verification: neither selected lote id nor selected place id appears in
      // the instructions or any message of the run, not only in the turn block
      const input = wholeInputOf(world);

      expect(input).not.toContain(world.selectedLote!);
      expect(input).not.toContain(world.selectedPlace!);
      expect(sentContextOf(world)).not.toContain(MOINHO);
    })
    .scenario("Um comentário ou uma citação enviados com um pedido só entram nesse turno")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and(
      "que a Ana enviou o comentário «Estas interessam, mas a equipa está ocupada até dezembro» e a citação «Município de Leiria» do campo «entidade adjudicante» de «Escola Básica de Marrazes» com o pedido «o que há hoje até 30 km?»",
    )(async (world: SendWorld) => {
      await commentAs(world, [ESCOLA], "Estas interessam, mas a equipa está ocupada até dezembro");
      await citeEntidade(world, ESCOLA, "Município de Leiria");
      await ask(world, "o que há hoje até 30 km?", "all");

      // fixture verification: both items went with the first request
      expect(sentContextOf(world)).toContain(
        "Estas interessam, mas a equipa está ocupada até dezembro",
      );
      expect(sentContextOf(world)).toContain("Município de Leiria");
    })
    .when("a Ana pergunta ao assistente «e os de Leiria?»")(async (world: SendWorld) => {
      // The comment is already sent, so the id names an item that is no longer unsent: the request
      // reads its unsent items and attaches none of them.
      const sent = await world.store.contexts().sentOf(world.company.id, ANA_ID);

      await ask(
        world,
        "e os de Leiria?",
        sent.map((item) => item.id),
      );
    })
    .then(
      "o modelo do assistente não recebe o comentário «Estas interessam, mas a equipa está ocupada até dezembro» nem a citação «Município de Leiria» no bloco de contexto enviado do segundo pedido",
    )((world: SendWorld) => {
      // communication verification
      expect(sentContextOf(world)).not.toContain(
        "Estas interessam, mas a equipa está ocupada até dezembro",
      );
      expect(sentContextOf(world)).not.toContain("Município de Leiria");
    })
    .and("o comentário e a citação continuam ligados à primeira mensagem")(
      async (world: SendWorld) => {
        const sent = await world.store.contexts().sentOf(world.company.id, ANA_ID);
        const history = await world.store.conversations().history(world.company.id, ANA_ID);
        const first = history.messages[0]?.id;

        // state verification
        expect(sent.map((item) => item.content.kind).sort()).toEqual(["citation", "comment"]);
        expect(sent.map((item) => item.sentWithMessageId)).toEqual([first, first]);
      },
    )
    .scenario(
      "Um comentário guardado durante um pedido fica por enviar e fica fora da entrada do modelo",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and("que a Ana começou o pedido «o que há hoje até 30 km?»")(() => undefined)
    .when(
      "a Ana guarda, enquanto o assistente responde, o comentário «Não é para já» sobre o lote 1 de «Escola Básica de Marrazes»",
    )(async (world: SendWorld) => {
      // An unsent comment that the request attaches, so the request reads its unsent items.
      await commentAs(world, [ESCOLA], "Ver depois");

      world.customRuntime = new ScriptedAssistantRuntime(async () => {
        await commentAs(world, [ESCOLA], "Não é para já");

        return repliedTo("Certo.");
      });

      await ask(world, "o que há hoje até 30 km?", "all");
    })
    .then("o modelo do assistente não recebe o comentário «Não é para já»")((world: SendWorld) => {
      // communication verification
      expect(lastTurnInput(world)).not.toContain("Não é para já");
    })
    .and("o comentário «Não é para já» continua por enviar")(async (world: SendWorld) => {
      // state verification: the comment saved during the reply is unsent and not among the sent ones
      expect((await unsentOf(world)).map((item) => item.text)).toEqual(["Não é para já"]);
      expect(
        (await world.store.contexts().sentOf(world.company.id, ANA_ID)).map((item) => item.text),
      ).not.toContain("Não é para já");
    })
    .scenario(
      "O assistente deixa um comentário sobre um lote, que fica por enviar com o autor «Assistente»",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and(
      "que o modelo do assistente pede a ação «comment» sobre o lote 1 de «Escola Básica de Marrazes» com o texto «Vale a pena ver o prazo de execução»",
    )(async (world: SendWorld) => {
      world.customRuntime = new ScriptedAssistantRuntime(async (request) => {
        const called = await request.tools.call("comment", {
          loteIds: [await loteIdOf(world, ESCOLA)],
          text: "Vale a pena ver o prazo de execução",
        });

        world.step = called.step;

        return repliedTo("Deixei o comentário.");
      });
    })
    .when("a Ana pergunta ao assistente «deixa um comentário sobre a Escola»")((world: SendWorld) =>
      ask(world, "deixa um comentário sobre a Escola"),
    )
    .then("o passo «comment» termina com o resultado «applied»")((world: SendWorld) => {
      // result verification
      expect(world.step?.outcome).toBe("applied");
    })
    .and("a Ana tem 1 comentário por enviar com o autor «Assistente»")(async (world: SendWorld) => {
      const items = await unsentOf(world);

      // state verification
      expect(items.map((item) => item.author)).toEqual(["assistant"]);
    })
    .scenario(
      "O assistente cita um excerto de um concurso, que fica por enviar com o autor «Assistente»",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and(
      "que o modelo do assistente pede a ação «cite» do excerto «Município de Leiria» do campo «entidade adjudicante» de «Escola Básica de Marrazes»",
    )((world: SendWorld) => {
      world.customRuntime = new ScriptedAssistantRuntime(async (request) => {
        const called = await request.tools.call("cite", {
          concursoId: await concursoIdOf(world, ESCOLA),
          field: "entidade",
          excerpt: "Município de Leiria",
        });

        world.step = called.step;

        return repliedTo("Citei a entidade.");
      });
    })
    .when("a Ana pergunta ao assistente «cita a entidade da Escola»")((world: SendWorld) =>
      ask(world, "cita a entidade da Escola"),
    )
    .then("o passo «cite» termina com o resultado «applied»")((world: SendWorld) => {
      // result verification
      expect(world.step?.outcome).toBe("applied");
    })
    .and(
      "a Ana tem 1 citação por enviar com o autor «Assistente» e o excerto «Município de Leiria»",
    )(async (world: SendWorld) => {
      const items = await unsentOf(world);

      // state verification
      expect(
        items.map((item) => ({
          author: item.author,
          excerpt: item.content.kind === "citation" ? item.content.citation.value : null,
        })),
      ).toEqual([{ author: "assistant", excerpt: "Município de Leiria" }]);
    })
    .scenario(
      "O assistente deixa um comentário sem texto sobre um lote, que aparece como citação sem contar nem seguir ao Enviar",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and(
      "que o modelo do assistente pede a ação «comment» sobre o lote 1 de «Escola Básica de Marrazes» sem texto",
    )((world: SendWorld) => {
      world.customRuntime = new ScriptedAssistantRuntime(async (request) => {
        const called = await request.tools.call("comment", {
          loteIds: [await loteIdOf(world, ESCOLA)],
          text: "",
        });

        world.step = called.step;

        return repliedTo("Deixei a citação.");
      });
    })
    .when("a Ana pergunta ao assistente «deixa uma citação sobre a Escola»")((world: SendWorld) =>
      ask(world, "deixa uma citação sobre a Escola"),
    )
    .then("o passo «comment» termina com o resultado «applied»")((world: SendWorld) => {
      // result verification
      expect(world.step?.outcome).toBe("applied");
    })
    .and("o contexto por enviar tem o título «Contexto (0) · só segue ao Enviar»")(
      async (world: SendWorld) => {
        const view = (await makeGetContext(world).execute(contextFor(world))).getOrThrow();

        // result verification: the empty comment is neither counted nor sent
        expect(ContextViewModel.fromDomain(view).title).toBe("Contexto (0) · só segue ao Enviar");
      },
    )
    .and("o contexto por enviar mostra a citação «Citação · lotes» com o autor «Assistente»")(
      async (world: SendWorld) => {
        const view = (await makeGetContext(world).execute(contextFor(world))).getOrThrow();
        const rows = ContextViewModel.fromDomain(view).items;

        // state verification: the row reads as a citação and names the assistant as its author
        expect(rows.map((row) => row.heading)).toEqual(["Citação · lotes"]);
        expect(rows.map((row) => row.authorLabel)).toEqual(["Assistente"]);
      },
    )
    .scenario("Editar um comentário escrito pelo assistente passa a mostrar a pessoa como autora")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and(
      "que a Ana tem o comentário por enviar «Vale a pena ver o prazo de execução» escrito pelo assistente sobre o lote 1 de «Escola Básica de Marrazes»",
    )(async (world: SendWorld) => {
      world.customRuntime = new ScriptedAssistantRuntime(async (request) => {
        const called = await request.tools.call("comment", {
          loteIds: [await loteIdOf(world, ESCOLA)],
          text: "Vale a pena ver o prazo de execução",
        });

        world.step = called.step;

        return repliedTo("Deixei o comentário.");
      });

      await ask(world, "deixa um comentário sobre a Escola");
    })
    .when("a Ana edita o comentário para «Ver o prazo de execução com a direção de obra»")(
      async (world: SendWorld) => {
        const [item] = await unsentOf(world);

        if (item === undefined) throw new Error("The scenario expects the assistant's comment.");

        await new EditContextItemUseCase(contextsOf(world)).execute(contextFor(world), {
          id: item.id,
          text: "Ver o prazo de execução com a direção de obra",
        });
      },
    )
    .then(
      "o comentário tem o texto «Ver o prazo de execução com a direção de obra» e o autor deixa de ser «Assistente»",
    )(async (world: SendWorld) => {
      const [item] = await unsentOf(world);

      // state verification
      expect(item?.text).toBe("Ver o prazo de execução com a direção de obra");
      expect(item?.author).toBe("person");
      expect(item?.writtenInMessageId).toBeNull();
    })
    .scenario("Um pedido com contexto acima do limite do turno é recusado antes de chamar o modelo")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and(
      "que a Ana tem 14 comentários por enviar, com 2 000 caracteres cada, sobre o lote 1 de «Escola Básica de Marrazes»",
    )(async (world: SendWorld) => {
      for (let each = 0; each < 14; each += 1) {
        await commentAs(world, [ESCOLA], "a".repeat(2000));
      }
    })
    .when("a Ana pergunta ao assistente «resume tudo»")((world: SendWorld) =>
      ask(world, "resume tudo", "all"),
    )
    .then(
      "o pedido ao assistente é recusado com a mensagem «O contexto é demasiado grande: retire comentários ou citações.»",
    )((world: SendWorld) => {
      // result verification
      expect(world.lastResult?.isOk).toBe(false);
      expect(world.lastResult?.isOk ? "" : world.lastResult?.error.message).toBe(
        "O contexto é demasiado grande: retire comentários ou citações.",
      );
    })
    .and("o modelo do assistente não é chamado")((world: SendWorld) => {
      // communication verification
      expect(scriptedOf(world).calls).toHaveLength(0);
    })
    .and("a conversa da Ana continua vazia")(async (world: SendWorld) => {
      const history = await world.store.conversations().history(world.company.id, ANA_ID);

      // state verification
      expect(history.messages).toHaveLength(0);
    })
    .and("os 14 comentários continuam por enviar")(async (world: SendWorld) => {
      // state verification
      expect(await unsentOf(world)).toHaveLength(14);
    })
    .scenario(
      "Um lote que saiu do raio chega ao modelo só com o título do concurso, a distância e o raio",
    )
    .given(
      "que o Prumod tem o concurso «Requalificação do Moinho» com o lote 1 em Leiria, Pombal, Todas",
    )(async (world: SendWorld) => {
      // A distinct entidade and obra, so that the check below can tell them apart from the title.
      world.concursos.push({
        titulo: MOINHO,
        texto: `Anúncio público de ${MOINHO}.`,
        publicationDate: isoDate("02/12/2026"),
        distrito: "Leiria",
        concelho: "Pombal",
        freguesia: "Todas",
        entidade: "Entidade do Moinho de teste",
        obra: "Cobertura do moinho antigo",
      });
      await ensureSeeded(world);
    })
    .and(
      "que a Ana comentou o lote 1 de «Requalificação do Moinho» com o texto «Ver com a equipa»",
    )((world: SendWorld) => commentAs(world, [MOINHO], "Ver com a equipa"))
    .and("que a empresa passou a ter o raio de pesquisa de 10 km")((world: SendWorld) => {
      // The same company (its id is the one the database holds), with the new radius.
      const { company } = world;

      world.company = new Company(
        company.id,
        company.name,
        company.morada,
        company.location,
        SearchRadius.make(10),
        company.alvara,
      );
    })
    .when("a Ana pergunta ao assistente «resume o meu comentário»")(async (world: SendWorld) => {
      await ask(world, "resume o meu comentário", "all");
    })
    .then(
      "o modelo do assistente recebe, para o lote 1 de «Requalificação do Moinho», só o título do concurso, a distância de 23 km e o raio de 10 km",
    )((world: SendWorld) => {
      // communication verification
      const sent = sentContextOf(world);

      expect(sent).toContain(MOINHO);
      expect(sent).toContain("23 km");
      expect(sent).toContain("raio de 10 km");
      expect(sent).not.toContain("Pombal");
      expect(sent).not.toContain("Entidade do Moinho de teste");
      expect(sent).not.toContain("Cobertura do moinho antigo");
      expect(sent).not.toContain("Lote 1");
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory stores, sending context to the assistant", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("The Drizzle stores, sending context to the assistant", () => {
  bind(() => DatabaseAssistantStore.create());
});
