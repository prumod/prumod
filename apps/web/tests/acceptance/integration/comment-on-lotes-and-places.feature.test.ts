import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/assistant/comment-on-lotes-and-places.feature";
import {
  CiteUseCase,
  ClearUnsentContextUseCase,
  CommentUseCase,
  DeleteContextItemUseCase,
  EditContextItemUseCase,
  GetContextUseCase,
  contextItemRefusalResponse,
  type ContextItem,
  type ContextView,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  defaultSearch,
  FindLotesUseCase,
  GetCitableConcursoUseCase,
} from "../../../src/shared/modules/discovery/discovery.js";
import type { Step } from "../../../src/shared/actions/actions.js";
import { createActionCatalogue } from "../../../src/compositionRoot.server.js";
import { winterInstant } from "../../support/discoveryWorld.js";
import { isoDate } from "../../support/tables.js";
import {
  ANA_ID,
  BRUNO_ID,
  DatabaseAssistantStore,
  MemoryAssistantStore,
  type AssistantStore,
  type Rows,
  type World,
  at10,
  contextFor,
  defaultCompany,
  ensureSeeded,
  makeListLotes,
  places,
} from "../../support/assistantWorld.js";
import { ScriptedAssistantRuntime } from "../../../src/pages/discovery/modules/assistant/assistant.js";

// High-value acceptance tests binding the @backend scenarios of
// features/assistant/comment-on-lotes-and-places.feature on both ContextItemRepository adapters:
// in-memory, and Drizzle on disposable Postgres accessed as cairn_web. The browser suite binds the
// scenarios without the @backend tag.

const MARRAZES = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const ESCOLA = "Escola Básica de Marrazes";
const PAVILHAO = "Pavilhão Desportivo";

type CommentWorld = World & {
  step?: Step;
  status?: number;
  saved?: ContextItem;
  brunoContext?: ContextView;
};

function addConcursos(world: CommentWorld, titulos: readonly string[]) {
  for (const titulo of titulos) {
    world.concursos.push({
      titulo,
      texto: `Anúncio público de ${titulo}.`,
      publicationDate: isoDate("02/12/2026"),
      ...MARRAZES,
    });
  }
}

function services(world: CommentWorld) {
  const contexts = world.store.contexts();
  const findLotes = new FindLotesUseCase({ lotes: world.store.lotes(), places });
  const comment = new CommentUseCase({ contexts, findLotes, places, newId: randomUUID });
  const concursos = new GetCitableConcursoUseCase({ lotes: world.store.lotes(), places });
  const cite = new CiteUseCase({ contexts, concursos, newId: randomUUID });

  return {
    contexts,
    comment,
    getContext: new GetContextUseCase({ contexts, findLotes, places, concursos }),
    edit: new EditContextItemUseCase(contexts),
    remove: new DeleteContextItemUseCase(contexts),
    clear: new ClearUnsentContextUseCase(contexts),
    catalogue: createActionCatalogue(world.store.companies(), undefined, { comment, cite }),
  };
}

/** A comment's targets: only a comment has them, and this file's scenarios read comments. */
function targetsOfItem(item: ContextItem) {
  if (item.content.kind !== "comment") throw new Error("A citation has no targets.");

  return item.content.targets;
}

/** The id of a lote of a seeded concurso, read as the page reads it: through the listing. */
async function loteIdOf(world: CommentWorld, titulo: string, numero = 1) {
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

async function commentAs(
  world: CommentWorld,
  userId: string,
  titulos: readonly string[],
  text: string,
) {
  await ensureSeeded(world);

  const loteIds = await Promise.all(titulos.map((titulo) => loteIdOf(world, titulo)));

  world.step = await services(world).catalogue.execute("comment", contextFor(world, userId), {
    loteIds,
    text,
  });
}

async function unsentOf(world: CommentWorld, userId = ANA_ID) {
  await ensureSeeded(world);

  return services(world).contexts.unsentOf(world.company.id, userId);
}

async function onlyCommentOf(world: CommentWorld, userId = ANA_ID) {
  const [item, ...others] = await unsentOf(world, userId);

  if (item === undefined || others.length > 0)
    throw new Error("The scenario expects exactly one comment.");

  return item;
}

async function ensureSeededWith(world: CommentWorld, titulos: readonly string[]) {
  addConcursos(world, titulos);
  await ensureSeeded(world);
}

function bind(createStore: () => Promise<AssistantStore>) {
  let store: AssistantStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  const concursosOf = (world: CommentWorld, { table }: { table: Rows }) =>
    ensureSeededWith(
      world,
      table.map((row) => row["concurso"]!),
    );

  const concursoOf = (titulo: string) => (world: CommentWorld) => ensureSeededWith(world, [titulo]);

  const anaHasComment = (text: string, titulos: readonly string[]) => (world: CommentWorld) =>
    commentAs(world, ANA_ID, titulos, text);

  async function brunoTries(world: CommentWorld, action: string | undefined) {
    const item = await onlyCommentOf(world);
    const { edit, remove } = services(world);
    const brunosContext = contextFor(world, BRUNO_ID);

    const result =
      action === "editar"
        ? await edit.execute(brunosContext, { id: item.id, text: "Texto do Bruno" })
        : await remove.execute(brunosContext, { id: item.id });

    world.status = result.isOk ? 200 : contextItemRefusalResponse(result.error).status;
  }

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      (): CommentWorld => {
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
      "Um comentário refere os lotes escolhidos, guarda a hora e não copia os dados dos lotes",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(concursosOf)
    .when(
      "a Ana guarda um comentário sobre o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo» com o texto «Estas interessam, mas a equipa está ocupada até dezembro»",
    )(async (world: CommentWorld) => {
      await commentAs(
        world,
        ANA_ID,
        [ESCOLA, PAVILHAO],
        "Estas interessam, mas a equipa está ocupada até dezembro",
      );
    })
    .then("a Ana tem 1 comentário por enviar")(async (world: CommentWorld) => {
      // result verification
      expect(world.step?.outcome).toBe("applied");
      expect(await unsentOf(world)).toHaveLength(1);
    })
    .and(
      "o comentário refere o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo» pelo identificador",
    )(async (world: CommentWorld) => {
      const item = await onlyCommentOf(world);

      // state verification
      expect(targetsOfItem(item).kind).toBe("lotes");
      expect([...targetsOfItem(item).ids].sort()).toEqual(
        [await loteIdOf(world, ESCOLA), await loteIdOf(world, PAVILHAO)].sort(),
      );
    })
    .and("o comentário guarda a hora de 02/12/2026 às 10:00")(async (world: CommentWorld) => {
      const item = await onlyCommentOf(world);

      // state verification
      expect(item.createdAt.toISOString()).toBe("2026-12-02T10:00:00.000Z");
    })
    .and("o comentário não guarda os dados dos lotes, só as referências a eles")(
      async (world: CommentWorld) => {
        const item = await onlyCommentOf(world);
        const stored = JSON.stringify(item);
        const targets = targetsOfItem(item);

        // state verification: the targets are the two lote ids and nothing else
        expect({ ...targets, ids: [...targets.ids].sort() }).toStrictEqual({
          kind: "lotes",
          ids: [await loteIdOf(world, ESCOLA), await loteIdOf(world, PAVILHAO)].sort(),
        });
        expect(stored).not.toContain(ESCOLA);
        expect(stored).not.toContain(PAVILHAO);
        expect(stored).not.toContain("Marrazes e Barosa");
      },
    )
    .and("o modelo do assistente não é chamado")(async (world: CommentWorld) => {
      const conversation = await world.store.conversations().history(world.company.id, ANA_ID);

      // communication verification
      expect(world.runtime.calls).toHaveLength(0);
      expect(conversation.messages).toHaveLength(0);
    })
    .scenario("Dois comentários com o mesmo texto sobre a mesma seleção são dois comentários")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .when(
      "a Ana guarda o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes» duas vezes",
    )(async (world: CommentWorld) => {
      await commentAs(world, ANA_ID, [ESCOLA], "Vale a pena ver");
      await commentAs(world, ANA_ID, [ESCOLA], "Vale a pena ver");
    })
    .then("a Ana tem 2 comentários por enviar")(async (world: CommentWorld) => {
      // state verification
      expect(await unsentOf(world)).toHaveLength(2);
    })
    .scenario("Os comentários de uma pessoa não aparecem a outra pessoa da mesma empresa")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and(
      "que a Ana tem o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes»",
    )(anaHasComment("Vale a pena ver", [ESCOLA]))
    .and("que o Bruno tem acesso aprovado à mesma empresa")(async (world: CommentWorld) => {
      await ensureSeeded(world);
    })
    .when("o Bruno consulta os seus comentários e as marcas dos lotes")(
      async (world: CommentWorld) => {
        await ensureSeeded(world);

        world.brunoContext = (
          await services(world).getContext.execute(contextFor(world, BRUNO_ID))
        ).getOrThrow();
      },
    )
    .then("o Bruno não tem comentários")((world: CommentWorld) => {
      // result verification
      expect(world.brunoContext?.items).toEqual([]);
    })
    .and("o lote 1 de «Escola Básica de Marrazes» não tem marca de comentado para o Bruno")(
      async (world: CommentWorld) => {
        const bruno = world.brunoContext;

        if (bruno === undefined) throw new Error("Bruno's context was not read.");

        // result verification: the lote is listed, and unmarked
        expect(bruno.marks.loteIds).not.toContain(await loteIdOf(world, ESCOLA));
      },
    )
    .scenario("Editar ou apagar um comentário de outra pessoa responde como se não existisse")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .and(
      "que a Ana tem o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes»",
    )(anaHasComment("Vale a pena ver", [ESCOLA]))
    .and("que o Bruno tem acesso aprovado à mesma empresa")(async (world: CommentWorld) => {
      await ensureSeeded(world);
    })
    .when("o Bruno tenta <ação> o comentário da Ana")(
      async (world: CommentWorld, { rawExample }: { rawExample: Record<string, string> }) => {
        await brunoTries(world, rawExample["ação"]);
      },
    )
    .then("o servidor responde com o código 404")((world: CommentWorld) => {
      // result verification
      expect(world.status).toBe(404);
    })
    .and("o comentário da Ana continua com o texto «Vale a pena ver»")(
      async (world: CommentWorld) => {
        // state verification
        expect((await onlyCommentOf(world)).text).toBe("Vale a pena ver");
      },
    )
    .scenario("Editar um comentário por enviar troca o texto e mantém os lotes e a hora de criação")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(concursosOf)
    .and(
      "que a Ana guardou às 10:00 o comentário «Vale a pena ver» sobre o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo»",
    )(anaHasComment("Vale a pena ver", [ESCOLA, PAVILHAO]))
    .and("que são 10:15 de 02/12/2026, hora de Lisboa")((world: CommentWorld) => {
      world.now = winterInstant(2, 12, 10, 15);
    })
    .when("a Ana edita o comentário para «Esta interessa, mas só depois de dezembro»")(
      async (world: CommentWorld) => {
        const item = await onlyCommentOf(world);

        const edited = await services(world).edit.execute(contextFor(world), {
          id: item.id,
          text: "Esta interessa, mas só depois de dezembro",
        });

        if (!edited.isOk) throw new Error(edited.error.message);

        world.saved = edited.value;
      },
    )
    .then("o comentário tem o texto «Esta interessa, mas só depois de dezembro»")(
      async (world: CommentWorld) => {
        // state verification
        expect((await onlyCommentOf(world)).text).toBe("Esta interessa, mas só depois de dezembro");
      },
    )
    .and(
      "o comentário continua a referir o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo»",
    )(async (world: CommentWorld) => {
      const item = await onlyCommentOf(world);

      // state verification
      expect([...targetsOfItem(item).ids].sort()).toEqual(
        [await loteIdOf(world, ESCOLA), await loteIdOf(world, PAVILHAO)].sort(),
      );
    })
    .and("a hora de criação do comentário mantém-se em 02/12/2026 às 10:00")(
      async (world: CommentWorld) => {
        const item = await onlyCommentOf(world);

        // state verification
        expect(item.createdAt.toISOString()).toBe("2026-12-02T10:00:00.000Z");
        expect(item.updatedAt.toISOString()).toBe("2026-12-02T10:15:00.000Z");
      },
    )
    .scenario("Um comentário com mais de 2 000 caracteres é recusado")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoOf(ESCOLA))
    .when(
      "a Ana tenta guardar um comentário com 2 001 caracteres sobre o lote 1 de «Escola Básica de Marrazes»",
    )(async (world: CommentWorld) => {
      await commentAs(world, ANA_ID, [ESCOLA], "a".repeat(2001));
    })
    .then("o pedido é recusado com o motivo «invalidInput»")((world: CommentWorld) => {
      // result verification
      expect(world.step).toMatchObject({ outcome: "refused", reason: "invalidInput" });
    })
    .and("a Ana não tem comentários por enviar")(async (world: CommentWorld) => {
      // state verification
      expect(await unsentOf(world)).toEqual([]);
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory ContextItemRepository, commenting lotes and places", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("The Drizzle ContextItemRepository, commenting lotes and places", () => {
  bind(() => DatabaseAssistantStore.create());
});
