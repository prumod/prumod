import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/assistant/cite-an-excerpt.feature";
import {
  CiteUseCase,
  CommentUseCase,
  EditContextItemUseCase,
  GetContextUseCase,
  type CitableField,
  type CitationItemView,
  type ContextView,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { ScriptedAssistantRuntime } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  FindLotesUseCase,
  GetCitableConcursoUseCase,
  type CitableConcurso,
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
  contextFor,
  defaultCompany,
  ensureSeeded,
  places,
  type AssistantStore,
  type ConcursoInput,
  type World,
  EVERY_CONCURSO,
} from "../../support/assistantWorld.js";

// High-value acceptance tests binding the @backend scenarios of
// features/assistant/cite-an-excerpt.feature on both ContextItemRepository adapters: in-memory, and
// Drizzle on disposable Postgres accessed as cairn_web. The browser suite binds the other scenarios.

const ESCOLA = "Escola Básica de Marrazes";
const PAVILHAO = "Pavilhão Desportivo";
const BIBLIOTECA = "Biblioteca Municipal de Coimbra";

const MARRAZES = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const COIMBRA = { distrito: "Coimbra", concelho: "Coimbra", freguesia: "Todas" };

const LONG_TEXT = "Concurso público para requalificação da cobertura da escola. ".repeat(20);

/** The folded words of a título, as the discovery repositories search them: no case, no accents. */
function nameWords(titulo: string) {
  return titulo
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}

/** The Gherkin name of each citable field, as the scenarios write it. */
const FIELD_OF = new Map<string, CitableField>([
  ["título", "titulo"],
  ["entidade adjudicante", "entidade"],
  ["plataforma", "plataforma"],
  ["texto do anúncio", "texto"],
  ["descrição das alterações", "descricaoAlteracoes"],
  ["obra", "obra"],
]);

function fieldOf(campo: string): CitableField {
  const field = FIELD_OF.get(campo);

  if (field === undefined) throw new Error(`«${campo}» is not a citable field.`);

  return field;
}

type CiteWorld = World & {
  step?: Step;
  /** The title of the concurso the last Given added: the one «a Ana cita» refers to. */
  currentTitulo?: string;
  brunoContext?: ContextView;
};

function addConcurso(
  world: CiteWorld,
  titulo: string,
  place: { distrito: string; concelho: string; freguesia: string },
  extra: Partial<ConcursoInput> = {},
) {
  const concurso: ConcursoInput = {
    titulo,
    texto: `Anúncio público de ${titulo}.`,
    publicationDate: isoDate("02/12/2026"),
    ...place,
    ...extra,
  };

  world.concursos.push(concurso);
  world.currentTitulo = titulo;
}

/** Sets the text of a citable field of the concurso or lote it names: what the Given describes. */
function setField(world: CiteWorld, campo: string, texto: string) {
  const field = fieldOf(campo);
  const titulo = world.currentTitulo!;

  if (field === "descricaoAlteracoes") throw new Error(`«${campo}» is not set by a Given.`);

  world.concursos = world.concursos.map((concurso) => {
    if (concurso.titulo !== titulo) return concurso;

    switch (field) {
      case "titulo":
        return { ...concurso, titulo: texto };
      case "entidade":
        return { ...concurso, entidade: texto };
      case "plataforma":
        return { ...concurso, plataforma: texto };
      case "texto":
        return { ...concurso, texto };
      case "obra":
        return { ...concurso, obra: texto };
    }
  });

  if (field === "titulo") world.currentTitulo = texto;
}

function services(world: CiteWorld) {
  const contexts = world.store.contexts();
  const findLotes = new FindLotesUseCase({ lotes: world.store.lotes(), places });
  const concursos = new GetCitableConcursoUseCase({ lotes: world.store.lotes(), places });
  const comment = new CommentUseCase({ contexts, findLotes, places, newId: randomUUID });
  const cite = new CiteUseCase({ contexts, concursos, newId: randomUUID });

  return {
    contexts,
    concursos,
    edit: new EditContextItemUseCase(contexts),
    getContext: new GetContextUseCase({ contexts, findLotes, places, concursos }),
    catalogue: createActionCatalogue(world.store.companies(), undefined, { comment, cite }),
  };
}

/** The concurso the assistant's reads see, by its título, inside or outside the radius. */
async function concursoIdOf(world: CiteWorld, titulo: string) {
  await ensureSeeded(world);

  const lote = (
    await world.store.lotes().findByTitleWords(nameWords(titulo), EVERY_CONCURSO)
  ).lotes.find((each) => each.concurso.titulo === titulo);

  if (lote === undefined) throw new Error(`The store has no concurso «${titulo}».`);

  return lote.concurso.id;
}

async function readOf(world: CiteWorld, titulo: string) {
  return services(world).concursos.execute(contextFor(world), await concursoIdOf(world, titulo));
}

async function shownOf(world: CiteWorld, titulo: string): Promise<CitableConcurso> {
  const read = await readOf(world, titulo);

  if (!read.isOk) throw new Error(`«${titulo}» is not shown.`);

  return read.value;
}

async function loteIdOf(world: CiteWorld, titulo: string, numero = 1) {
  await ensureSeeded(world);

  const lote = (
    await world.store.lotes().findByTitleWords(nameWords(titulo), EVERY_CONCURSO)
  ).lotes.find((each) => each.concurso.titulo === titulo && each.numero === numero);

  if (lote === undefined) throw new Error(`The store has no lote ${numero} of «${titulo}».`);

  return lote.id;
}

/** One citation of Ana's, as the page reads it: its excerpt, note and origin. */
async function citationsOf(world: CiteWorld, userId = ANA_ID): Promise<CitationItemView[]> {
  await ensureSeeded(world);

  const view = (await services(world).getContext.execute(contextFor(world, userId))).getOrThrow();

  return view.items.flatMap((item) => (item.kind === "citation" ? [item] : []));
}

async function onlyCitationOf(world: CiteWorld) {
  const [item, ...others] = await citationsOf(world);

  if (item === undefined || others.length > 0)
    throw new Error("The scenario expects exactly one citation.");

  return item;
}

async function cite(
  world: CiteWorld,
  titulo: string,
  input: {
    field: string;
    excerpt: string;
    note?: string;
    loteTitulo?: string;
    /** The lote of `loteTitulo`; lote 1 when the scenario names none. */
    loteNumero?: number;
    anuncioNumero?: string;
  },
) {
  await ensureSeeded(world);

  const field = fieldOf(input.field);
  const concursoId = await concursoIdOf(world, titulo);

  const anuncioId =
    input.anuncioNumero === undefined
      ? undefined
      : (await shownOf(world, titulo)).anuncios.find((each) => each.numero === input.anuncioNumero)
          ?.id;

  // The obra cites the lote it belongs to: the lote 1 of the concurso, unless the scenario names one.
  const loteTitulo = input.loteTitulo ?? (field === "obra" ? titulo : undefined);

  const loteId =
    loteTitulo === undefined ? undefined : await loteIdOf(world, loteTitulo, input.loteNumero);

  // A key the scenario leaves out is left out of the input, not sent empty.
  const given = [
    ["concursoId", concursoId],
    ["field", field],
    ["excerpt", input.excerpt],
    ["note", input.note],
    ["loteId", loteId],
    ["anuncioId", anuncioId],
  ].filter((entry): entry is [string, string] => entry[1] !== undefined);

  world.step = await services(world).catalogue.execute(
    "cite",
    contextFor(world),
    Object.fromEntries(given),
  );
}

function bind(createStore: () => Promise<AssistantStore>) {
  let store: AssistantStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  const concursoGiven = (titulo: string, place: typeof MARRAZES) => (world: CiteWorld) => {
    addConcurso(world, titulo, place);
  };

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      (): CiteWorld => {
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
    .scenario("Citar o campo «<campo>» guarda o excerto, a nota e a origem no anúncio atual")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio atual «1001/2026» e o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )((world: CiteWorld) => {
      addConcurso(world, ESCOLA, MARRAZES, {
        anuncios: [{ numero: "1001/2026", publicationDate: isoDate("02/12/2026") }],
      });
    })
    .and("que o campo «<campo>» tem o texto «<texto>»")(
      (world: CiteWorld, { rawExample }: { rawExample: Record<string, string> }) => {
        setField(world, rawExample["campo"]!, rawExample["texto"]!);
      },
    )
    .when("a Ana cita o excerto «<excerto>» do campo «<campo>» com a nota «<nota>»")(
      async (world: CiteWorld, { rawExample }: { rawExample: Record<string, string> }) => {
        await cite(world, world.currentTitulo!, {
          field: rawExample["campo"]!,
          excerpt: rawExample["excerto"]!,
          note: rawExample["nota"]!,
        });
      },
    )
    .then(
      "a citação fica por enviar com o excerto «<excerto>», a nota «<nota>» e a origem «<origem>»",
    )(async (world: CiteWorld, { rawExample }: { rawExample: Record<string, string> }) => {
      // state verification
      const item = await onlyCitationOf(world);

      expect(item.excerpt).toBe(rawExample["excerto"]);
      expect(item.text).toBe(rawExample["nota"]);
      expect(item.origin).toBe(rawExample["origem"]);
    })
    .scenario("Citar a «descrição das alterações» guarda a origem do anúncio de alteração citado")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio «1001/2026» e a alteração «2002/2026» com descrição das alterações «Prazo prorrogado em 15 dias»",
    )((world: CiteWorld) => {
      addConcurso(world, ESCOLA, MARRAZES, {
        anuncios: [
          { numero: "1001/2026", publicationDate: isoDate("02/12/2026") },
          {
            numero: "2002/2026",
            publicationDate: isoDate("05/12/2026"),
            altera: true,
            descricaoAlteracoes: "Prazo prorrogado em 15 dias",
          },
        ],
      });
    })
    .when(
      "a Ana cita o excerto «Prazo prorrogado em 15 dias» do campo «descrição das alterações» do anúncio «2002/2026» com a nota «Confirmar novo prazo»",
    )(async (world: CiteWorld) => {
      await cite(world, ESCOLA, {
        field: "descrição das alterações",
        excerpt: "Prazo prorrogado em 15 dias",
        note: "Confirmar novo prazo",
        anuncioNumero: "2002/2026",
      });
    })
    .then(
      "a citação fica por enviar com o excerto «Prazo prorrogado em 15 dias», a nota «Confirmar novo prazo» e a origem «Escola Básica de Marrazes · Anúncio 2002/2026 · descrição das alterações»",
    )(async (world: CiteWorld) => {
      const item = await onlyCitationOf(world);

      expect(item.excerpt).toBe("Prazo prorrogado em 15 dias");
      expect(item.text).toBe("Confirmar novo prazo");
      expect(item.origin).toBe(
        "Escola Básica de Marrazes · Anúncio 2002/2026 · descrição das alterações",
      );
    })
    .scenario("Editar uma citação por enviar altera só a nota e mantém o excerto e a origem")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio atual «1001/2026» e o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )((world: CiteWorld) => {
      addConcurso(world, ESCOLA, MARRAZES, {
        anuncios: [{ numero: "1001/2026", publicationDate: isoDate("02/12/2026") }],
      });
    })
    .and(
      "que a Ana tem a citação «Município de Leiria» do campo «entidade adjudicante» com a nota «Confirmar a entidade» por enviar",
    )(async (world: CiteWorld) => {
      setField(world, "entidade adjudicante", "Município de Leiria");
      await cite(world, ESCOLA, {
        field: "entidade adjudicante",
        excerpt: "Município de Leiria",
        note: "Confirmar a entidade",
      });
    })
    .when("a Ana edita a nota da citação para «Confirmar o NIF da entidade»")(
      async (world: CiteWorld) => {
        const item = await onlyCitationOf(world);

        const edited = await services(world).edit.execute(contextFor(world), {
          id: item.id,
          text: "Confirmar o NIF da entidade",
        });

        if (!edited.isOk) throw new Error(edited.error.message);
      },
    )
    .then(
      "a citação fica por enviar com o excerto «Município de Leiria», a nota «Confirmar o NIF da entidade» e a origem «Escola Básica de Marrazes · Anúncio 1001/2026 · entidade adjudicante»",
    )(async (world: CiteWorld) => {
      const item = await onlyCitationOf(world);

      expect(item.excerpt).toBe("Município de Leiria");
      expect(item.text).toBe("Confirmar o NIF da entidade");
      expect(item.origin).toBe(
        "Escola Básica de Marrazes · Anúncio 1001/2026 · entidade adjudicante",
      );
    })
    .scenario(
      "Uma citação aceita nota vazia e recusa excerto acima de 1 000 ou nota acima de 2 000 caracteres",
    )
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o anúncio atual «1001/2026» e o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )((world: CiteWorld) => {
      addConcurso(world, ESCOLA, MARRAZES, {
        anuncios: [{ numero: "1001/2026", publicationDate: isoDate("02/12/2026") }],
      });
    })
    .and("que o campo «texto do anúncio» tem um texto com 1 200 caracteres")((world: CiteWorld) => {
      setField(world, "texto do anúncio", LONG_TEXT.slice(0, 1200));
    })
    .when("a Ana cita o excerto «Escola» do campo «título» sem nota")(async (world: CiteWorld) => {
      await cite(world, ESCOLA, { field: "título", excerpt: "Escola" });
    })
    .then("a citação fica por enviar com o excerto «Escola» e sem nota")(
      async (world: CiteWorld) => {
        const item = await onlyCitationOf(world);

        expect(item.excerpt).toBe("Escola");
        expect(item.text).toBe("");
      },
    )
    .when("a Ana tenta citar um excerto de 1 001 caracteres do campo «texto do anúncio»")(
      async (world: CiteWorld) => {
        await cite(world, ESCOLA, {
          field: "texto do anúncio",
          excerpt: LONG_TEXT.slice(0, 1001),
        });
      },
    )
    .then("o passo é recusado com o motivo «invalidInput»")((world: CiteWorld) => {
      // result verification
      expect(world.step).toMatchObject({ outcome: "refused", reason: "invalidInput" });
    })
    .when(
      "a Ana tenta citar o excerto «Escola» do campo «título» com uma nota de 2 001 caracteres",
    )(async (world: CiteWorld) => {
      await cite(world, ESCOLA, {
        field: "título",
        excerpt: "Escola",
        note: "a".repeat(2001),
      });
    })
    .then("o passo é recusado com o motivo «invalidInput»")((world: CiteWorld) => {
      // result verification
      expect(world.step).toMatchObject({ outcome: "refused", reason: "invalidInput" });
    })
    .scenario("Um excerto que não está no campo é recusado e não fica nenhuma citação")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoGiven(ESCOLA, MARRAZES))
    .and("que o campo «entidade adjudicante» tem o texto «Município de Leiria»")(
      (world: CiteWorld) => {
        setField(world, "entidade adjudicante", "Município de Leiria");
      },
    )
    .when(
      "a Ana cita o excerto «Município de Setúbal» do campo «entidade adjudicante» com a nota «Confirmar»",
    )(async (world: CiteWorld) => {
      await cite(world, ESCOLA, {
        field: "entidade adjudicante",
        excerpt: "Município de Setúbal",
        note: "Confirmar",
      });
    })
    .then("o passo é recusado com o motivo «excerptNotInField»")((world: CiteWorld) => {
      // result verification
      expect(world.step).toMatchObject({ outcome: "refused", reason: "excerptNotInField" });
    })
    .and("a Ana não tem citações por enviar")(async (world: CiteWorld) => {
      // state verification
      expect(await citationsOf(world)).toEqual([]);
    })
    .scenario("Citar um concurso fora do raio é recusado")
    .given("que o Prumod tem o concurso «Biblioteca Municipal de Coimbra», a 62 km")(
      (world: CiteWorld) => {
        addConcurso(world, BIBLIOTECA, COIMBRA);
      },
    )
    .when(
      "o catálogo de ações executa «cite» sobre o concurso «Biblioteca Municipal de Coimbra», no campo «título», com o excerto «Biblioteca Municipal de Coimbra»",
    )(async (world: CiteWorld) => {
      await cite(world, BIBLIOTECA, { field: "título", excerpt: BIBLIOTECA });
    })
    .then("o passo é recusado com o motivo «outsideRadius»")((world: CiteWorld) => {
      // result verification
      expect(world.step).toMatchObject({ outcome: "refused", reason: "outsideRadius" });
    })
    .and("nenhuma citação fica guardada")(async (world: CiteWorld) => {
      // state verification
      expect(await citationsOf(world)).toEqual([]);
    })
    .scenario(
      "Citar a obra de um lote fora do raio é recusado, mesmo com outro lote do concurso dentro do raio",
    )
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa e o lote 2 «Biblioteca de Coimbra» em Coimbra, Coimbra, a 62 km",
    )((world: CiteWorld) => {
      addConcurso(world, ESCOLA, MARRAZES, {
        lotes: [{ obra: "Biblioteca de Coimbra", ...COIMBRA }],
      });
    })
    .when(
      "o catálogo de ações executa «cite» sobre o concurso «Escola Básica de Marrazes», com o lote 2, no campo «obra», com o excerto «Biblioteca de Coimbra»",
    )(async (world: CiteWorld) => {
      await ensureSeeded(world);

      // fixture verification: the concurso is inside the radius through its lote 1
      expect((await shownOf(world, ESCOLA)).lotes.map((lote) => lote.numero)).toEqual([1]);

      await cite(world, ESCOLA, {
        field: "obra",
        excerpt: "Biblioteca de Coimbra",
        loteTitulo: ESCOLA,
        loteNumero: 2,
      });
    })
    .then("o passo é recusado com o motivo «outsideRadius»")((world: CiteWorld) => {
      // result verification
      expect(world.step).toMatchObject({ outcome: "refused", reason: "outsideRadius" });
    })
    .and("o passo diz que o lote está fora do raio de pesquisa da empresa")((world: CiteWorld) => {
      // result verification
      expect(world.step?.effect).toBe("O lote está fora do raio de pesquisa da empresa.");
    })
    .and("nenhuma citação fica guardada")(async (world: CiteWorld) => {
      // state verification
      expect(await citationsOf(world)).toEqual([]);
    })
    .scenario("Citar um lote que não pertence ao concurso é recusado com «notFound»")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoGiven(ESCOLA, MARRAZES))
    .and(
      "que o Prumod tem o concurso «Pavilhão Desportivo» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoGiven(PAVILHAO, MARRAZES))
    .when(
      "o catálogo de ações executa «cite» sobre o concurso «Escola Básica de Marrazes», com o lote 1 de «Pavilhão Desportivo», no campo «obra»",
    )(async (world: CiteWorld) => {
      await cite(world, ESCOLA, { field: "obra", excerpt: PAVILHAO, loteTitulo: PAVILHAO });
    })
    .then("o passo é recusado com o motivo «notFound»")((world: CiteWorld) => {
      // result verification
      expect(world.step).toMatchObject({ outcome: "refused", reason: "notFound" });
    })
    .and("nenhuma citação fica guardada")(async (world: CiteWorld) => {
      // state verification
      expect(await citationsOf(world)).toEqual([]);
    })
    .scenario("Uma citação é só da pessoa que a fez")
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(concursoGiven(ESCOLA, MARRAZES))
    .and(
      "que a Ana tem a citação «Município de Leiria» do campo «entidade adjudicante» por enviar",
    )(async (world: CiteWorld) => {
      setField(world, "entidade adjudicante", "Município de Leiria");
      await cite(world, ESCOLA, { field: "entidade adjudicante", excerpt: "Município de Leiria" });
    })
    .and("que o Bruno tem acesso aprovado à mesma empresa")(async (world: CiteWorld) => {
      await ensureSeeded(world);
    })
    .when("o Bruno consulta o seu contexto por enviar")(async (world: CiteWorld) => {
      await ensureSeeded(world);

      world.brunoContext = (
        await services(world).getContext.execute(contextFor(world, BRUNO_ID))
      ).getOrThrow();
    })
    .then("o Bruno não vê a citação")((world: CiteWorld) => {
      // result verification
      expect(world.brunoContext?.items.filter((item) => item.kind === "citation")).toEqual([]);
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory ContextItemRepository, citing an excerpt", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("The Drizzle ContextItemRepository, citing an excerpt", () => {
  bind(() => DatabaseAssistantStore.create());
});
