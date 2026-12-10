import { categorias } from "@prumod/shared/categorias";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { z } from "zod";
import { feature } from "../../../../../features/assistant/assistant-guidance.feature";
import { GuardedTools } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DatabaseLoteStore,
  MemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore, PlaceSeed } from "../../support/discoveryWorld.js";
import {
  GuidanceWorld,
  lisbonDeadlineOf,
  lisbonInstant,
  plain,
} from "../../support/guidanceWorld.js";
import { centsOf, fields } from "../../support/tables.js";

// High-value tests of the assistant's guidance rules: each scenario is a tool call through
// GuardedTools or a request through SendMessageUseCase with the scripted runtime, over real use
// cases and a real RadiusFilter. Every scenario runs on both adapters of LoteRepository: the
// in-memory one, and the Drizzle one on the disposable database, read as cairn_web. The browser
// suite binds the scenarios that have no @backend tag.

type Rows = readonly Readonly<Record<string, string>>[];

type Context = { world: GuidanceWorld };

const marrazes: PlaceSeed = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const at10On22October = ({ world }: Context) => {
  world.now = lisbonInstant("22/10/2026 10:00");
};

const candidatesSchema = z.object({
  inside: z.array(
    z
      .object({
        concursoId: z.string(),
        titulo: z.string(),
        distancia: z.string(),
        listado: z.boolean(),
      })
      .strict(),
  ),
  outside: z.array(
    z.object({ titulo: z.string(), distancia: z.string(), raio: z.string() }).strict(),
  ),
});

function candidatesOf(world: GuidanceWorld) {
  return candidatesSchema.parse(world.result);
}

const searchedSchema = z.object({
  concursos: z.array(z.object({ titulo: z.string(), prazoEntrega: z.string().nullable() })),
});

function searchedConcursosOf(world: GuidanceWorld) {
  return searchedSchema.parse(world.result).concursos;
}

function deadlineOf(world: GuidanceWorld, titulo: string) {
  const concurso = searchedConcursosOf(world).find((each) => each.titulo === titulo);

  if (concurso === undefined) throw new Error(`The search did not list ${titulo}.`);

  return concurso.prazoEntrega;
}

function resultText(world: GuidanceWorld) {
  return plain(JSON.stringify(world.result));
}

function stepOf(world: GuidanceWorld) {
  if (world.step === undefined) throw new Error("The assistant ran no tool.");

  return world.step;
}

function messageOf(world: GuidanceWorld) {
  if (world.message === undefined) throw new Error("The assistant gave no answer.");

  return world.message;
}

function replyOf(world: GuidanceWorld) {
  return plain(messageOf(world).reply);
}

/** The steps as GuardedTools recorded them, with the input of each call. */
function recordedStepsOf(world: GuidanceWorld) {
  const tools = world.runtime.calls[0]?.tools;

  if (!(tools instanceof GuardedTools)) throw new Error("The scripted runtime ran no guard.");

  return tools.steps();
}

/** A concurso of the Given tables, with the optional entidade and valor columns. */
function addConcursos(world: GuidanceWorld, table: Rows) {
  for (const row of table) {
    const titulo = row["concurso"]!;
    const entidade = row["entidade adjudicante"];
    const valor = row["valor anunciado"];

    if (entidade !== undefined) world.discovery.concurso(titulo).entidade = entidade;

    world.discovery.addLote({
      concurso: titulo,
      numero: 1,
      place: {
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      },
    });

    if (valor !== undefined) world.discovery.lote(titulo, 1).valorCents = centsOf(valor);
  }
}

function bind(createStore: () => Promise<LoteStore>) {
  let store: LoteStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      () => {
        if (store === undefined) throw new Error("The lote store was not created.");

        return { world: new GuidanceWorld(companyInLeiria(50), store) };
      },
    )
    .scenario("O assistente lê os dados de um concurso dentro do raio")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», da entidade «Município de Leiria», publicado em 20/10/2026, com prazo de entrega 28/10/2026 17:00 na plataforma «AcinGov»",
    )(({ world }: Context) => {
      world.lastConcurso = "Requalificação da Escola Básica de Marrazes";

      const concurso = world.discovery.concurso(world.lastConcurso);

      concurso.entidade = "Município de Leiria";
      concurso.publicationDate = "2026-10-20";
      concurso.deadline = lisbonInstant("28/10/2026 17:00");
      concurso.plataforma = "AcinGov";

      world.discovery.ensureLote(world.lastConcurso, marrazes);
    })
    .and("que o Prumod tem o lote 1 desse concurso:")(({ world }: Context, { table }) => {
      const lote = world.discovery.lote(world.lastConcurso, 1);
      const values = fields(table);

      lote.obra = values.get("obra");
      lote.valorCents = centsOf(values.get("valor anunciado"));
      lote.prazoExecucaoDias = Number(values.get("prazo de execução").replace(" dias", ""));
      lote.categoria =
        categorias.find((each) => each.name === values.get("categoria do CPV"))?.id ?? null;
      lote.place = {
        distrito: values.get("distrito"),
        concelho: values.get("concelho"),
        freguesia: values.get("freguesia"),
      };
    })
    .when(
      "o assistente lê o concurso «Requalificação da Escola Básica de Marrazes» através de «getConcurso»",
    )(async ({ world }: Context) => {
      await world.callTool("getConcurso", {
        concursoId: world.discovery.idOf("Requalificação da Escola Básica de Marrazes"),
      });
    })
    .then("o passo «getConcurso» tem o tipo «read» e termina com o resultado «applied»")(
      ({ world }: Context) => {
        // result verification
        expect(stepOf(world).action).toBe("getConcurso");
        expect(stepOf(world).kind).toBe("read");
        expect(stepOf(world).outcome).toBe("applied");
      },
    )
    .and(
      "o resultado inclui a entidade «Município de Leiria», o prazo de entrega «28/10/2026 17:00», a plataforma «AcinGov» e o valor «412 000 €»",
    )(({ world }: Context) => {
      // result verification
      for (const fact of ["Município de Leiria", "28/10/2026 17:00", "AcinGov", "412 000 €"])
        expect(resultText(world)).toContain(fact);
    })
    .scenario("O assistente recusa ler um concurso fora do raio sem expor os seus dados")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Biblioteca Municipal de Coimbra», da entidade «Município de Coimbra», com o lote 1 a 62 km da empresa e valor anunciado 950 000 €",
    )(({ world }: Context) => {
      world.discovery.concurso("Biblioteca Municipal de Coimbra").entidade = "Município de Coimbra";
      world.discovery.addLote({
        concurso: "Biblioteca Municipal de Coimbra",
        numero: 1,
        place: { kmFromCompany: 62 },
        valorCents: centsOf("950 000 €"),
      });
    })
    .when("o assistente lê o concurso «Biblioteca Municipal de Coimbra» através de «getConcurso»")(
      async ({ world }: Context) => {
        await world.callTool("getConcurso", {
          concursoId: world.discovery.idOf("Biblioteca Municipal de Coimbra"),
        });
      },
    )
    .then("o passo «getConcurso» é recusado com o motivo «outsideRadius»")(({ world }: Context) => {
      // result verification
      expect(stepOf(world).outcome).toBe("refused");
      expect(stepOf(world).reason).toBe("outsideRadius");
    })
    .and("o resultado diz que o concurso está a 62 km, fora do raio de pesquisa de 50 km")(
      ({ world }: Context) => {
        // result verification
        expect(resultText(world)).toContain(
          "O concurso está a 62 km, fora do raio de pesquisa de 50 km.",
        );
      },
    )
    .and("o resultado não inclui «Município de Coimbra» nem «950 000 €»")(({ world }: Context) => {
      // result verification
      expect(resultText(world)).not.toContain("Município de Coimbra");
      expect(resultText(world)).not.toContain("950 000 €");
    })
    .scenario("O assistente encontra um concurso pelo nome dentro do raio")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      world.discovery.addLote({
        concurso: "Mercado Municipal de Pombal",
        numero: 1,
        place: { distrito: "Leiria", concelho: "Pombal", freguesia: "Todas" },
      });
    })
    .when(
      "o assistente procura o concurso pelo nome «mercado de Pombal» através de «findConcurso»",
    )(async ({ world }: Context) => {
      await world.callTool("findConcurso", { name: "mercado de Pombal" });
    })
    .then("o passo «findConcurso» tem o tipo «read» e termina com o resultado «applied»")(
      ({ world }: Context) => {
        // result verification
        expect(stepOf(world).action).toBe("findConcurso");
        expect(stepOf(world).kind).toBe("read");
        expect(stepOf(world).outcome).toBe("applied");
      },
    )
    .and(
      "o resultado devolve o candidato «Mercado Municipal de Pombal» a 23 km, indicando se está listado",
    )(({ world }: Context) => {
      // result verification
      expect(candidatesOf(world).inside).toMatchObject([
        { titulo: "Mercado Municipal de Pombal", distancia: "23 km", listado: true },
      ]);
    })
    .scenario(
      "Quando o nome corresponde a vários concursos dentro do raio, o assistente devolve os candidatos e pergunta qual",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }) => {
      addConcursos(world, table);
    })
    .when("a Ana pergunta ao assistente «abre o mercado de Pombal»")(async ({ world }: Context) => {
      await world.ask("abre o mercado de Pombal");
    })
    .then(
      "o passo «findConcurso» termina com o resultado «applied» e devolve os dois candidatos «Remodelação do Mercado Municipal de Pombal» e «Cobertura do Mercado de Pombal»",
    )(({ world }: Context) => {
      // result verification
      const [step] = messageOf(world).steps;

      expect(step?.action).toBe("findConcurso");
      expect(step?.outcome).toBe("applied");
      expect(step?.effect).toContain("Remodelação do Mercado Municipal de Pombal");
      expect(step?.effect).toContain("Cobertura do Mercado de Pombal");
    })
    .and(
      "a resposta do assistente apresenta os dois concursos e pergunta qual deles a Ana pretende",
    )(({ world }: Context) => {
      // result verification
      expect(replyOf(world)).toContain("Remodelação do Mercado Municipal de Pombal");
      expect(replyOf(world)).toContain("Cobertura do Mercado de Pombal");
      expect(replyOf(world)).toMatch(/qual deles .*\?/i);
    })
    .scenario(
      "Quando o concurso procurado pelo nome está fora do raio, o assistente devolve apenas o título, a distância e o raio",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Biblioteca Municipal de Coimbra», da entidade «Município de Coimbra», com o lote 1 a 62 km da empresa e valor anunciado 950 000 €",
    )(({ world }: Context) => {
      world.discovery.concurso("Biblioteca Municipal de Coimbra").entidade = "Município de Coimbra";
      world.discovery.addLote({
        concurso: "Biblioteca Municipal de Coimbra",
        numero: 1,
        place: { kmFromCompany: 62 },
        valorCents: centsOf("950 000 €"),
      });
    })
    .when("a Ana pergunta ao assistente «abre a biblioteca de Coimbra»")(
      async ({ world }: Context) => {
        await world.ask("abre a biblioteca de Coimbra");
      },
    )
    .then(
      "o passo «findConcurso» devolve apenas o título «Biblioteca Municipal de Coimbra», a distância «62 km» e o raio «50 km»",
    )(({ world }: Context) => {
      // result verification
      const [step] = messageOf(world).steps;

      expect(step?.action).toBe("findConcurso");
      expect(step?.effect).toContain("Biblioteca Municipal de Coimbra");
      expect(step?.effect).toContain("62 km");
      expect(step?.effect).toContain("50 km");
      expect(plain(step?.effect ?? "")).not.toContain("Município de Coimbra");
      expect(plain(step?.effect ?? "")).not.toContain("950 000 €");
    })
    .and(
      "a resposta do assistente informa que «Biblioteca Municipal de Coimbra» está a 62 km e que o raio da empresa é 50 km",
    )(({ world }: Context) => {
      // result verification
      expect(replyOf(world)).toContain("Biblioteca Municipal de Coimbra");
      expect(replyOf(world)).toContain("a 62 km");
      expect(replyOf(world)).toContain("raio da empresa é 50 km");
    })
    .but("a resposta do assistente não refere «Município de Coimbra» nem «950 000 €»")(
      ({ world }: Context) => {
        // result verification
        expect(replyOf(world)).not.toContain("Município de Coimbra");
        expect(replyOf(world)).not.toContain("950 000 €");
      },
    )
    .scenario(
      "Quando o nome corresponde a concursos dentro e fora do raio, o assistente devolve o candidato dentro do raio e apenas título, distância e raio para o de fora",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }) => {
      addConcursos(world, table);
    })
    .when(
      "o assistente procura o concurso pelo nome «Mercado Municipal» através de «findConcurso»",
    )(async ({ world }: Context) => {
      await world.callTool("findConcurso", { name: "Mercado Municipal" });
    })
    .then("o passo «findConcurso» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(stepOf(world).action).toBe("findConcurso");
      expect(stepOf(world).outcome).toBe("applied");
    })
    .and(
      "o resultado devolve dentro do raio o candidato «Mercado Municipal de Pombal» com identificador, distância «23 km» e indicação se está listado",
    )(({ world }: Context) => {
      // result verification
      expect(candidatesOf(world).inside).toMatchObject([
        {
          concursoId: world.discovery.idOf("Mercado Municipal de Pombal"),
          titulo: "Mercado Municipal de Pombal",
          distancia: "23 km",
          listado: true,
        },
      ]);
    })
    .and(
      "o resultado devolve fora do raio apenas o título «Mercado Municipal de Coimbra», a distância «61 km» e o raio «50 km»",
    )(({ world }: Context) => {
      // result verification
      expect(candidatesOf(world).outside).toEqual([
        { titulo: "Mercado Municipal de Coimbra", distancia: "61 km", raio: "50 km" },
      ]);
    })
    .but("o resultado não inclui o identificador, «Município de Coimbra» nem «950 000 €»")(
      ({ world }: Context) => {
        // result verification
        expect(resultText(world)).not.toContain(
          world.discovery.idOf("Mercado Municipal de Coimbra"),
        );
        expect(resultText(world)).not.toContain("Município de Coimbra");
        expect(resultText(world)).not.toContain("950 000 €");
      },
    )
    .scenario(
      "Quando nenhum concurso corresponde ao nome procurado, o assistente informa que não encontrou resultados",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      world.discovery.addLote({
        concurso: "Mercado Municipal de Pombal",
        numero: 1,
        place: { distrito: "Leiria", concelho: "Pombal", freguesia: "Todas" },
      });
    })
    .when(
      "o assistente procura o concurso pelo nome «Ponte de Santarém» através de «findConcurso»",
    )(async ({ world }: Context) => {
      await world.callTool("findConcurso", { name: "Ponte de Santarém" });
    })
    .then("o passo «findConcurso» termina com o resultado «applied» e não devolve candidatos")(
      ({ world }: Context) => {
        // result verification
        expect(stepOf(world).outcome).toBe("applied");
        expect(candidatesOf(world)).toEqual({ inside: [], outside: [] });
      },
    )
    .scenario(
      "A pesquisa dos prazos mais urgentes filtra por «Aberto», ordena por prazo de entrega e deixa os prazos desconhecidos por último",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }) => {
      for (const row of table) {
        world.discovery.concurso(row["concurso"]!).deadline = lisbonDeadlineOf(
          row["prazo de entrega"]!,
        );
        world.discovery.addLote({ concurso: row["concurso"]!, numero: 1, place: marrazes });
      }
    })
    .when(
      "o assistente pesquisa os concursos abertos, por prazo de entrega, através de «searchLotes»",
    )(async ({ world }: Context) => {
      await world.callTool("searchLotes", { estado: ["aberto"], sort: "deadline" });
    })
    .then(
      "o resultado lista os concursos «Requalificação do Moinho», «Requalificação da Escola Básica de Marrazes», «Pavilhão Desportivo» e «Mercado Municipal de Pombal», por esta ordem",
    )(({ world }: Context) => {
      // result verification
      expect(searchedConcursosOf(world).map((concurso) => concurso.titulo)).toEqual([
        "Requalificação do Moinho",
        "Requalificação da Escola Básica de Marrazes",
        "Pavilhão Desportivo",
        "Mercado Municipal de Pombal",
      ]);
    })
    .and(
      "o prazo de «Requalificação do Moinho» é 24/10/2026 12:00 e o de «Requalificação da Escola Básica de Marrazes» é 28/10/2026 17:00",
    )(({ world }: Context) => {
      // result verification
      expect(deadlineOf(world, "Requalificação do Moinho")).toBe("24/10/2026 12:00");

      expect(deadlineOf(world, "Requalificação da Escola Básica de Marrazes")).toBe(
        "28/10/2026 17:00",
      );
    })
    .and("o prazo de «Mercado Municipal de Pombal» não está indicado")(({ world }: Context) => {
      // result verification
      expect(deadlineOf(world, "Mercado Municipal de Pombal")).toBeNull();
    })
    .but("o resultado não inclui «Estrada Municipal Antiga»")(({ world }: Context) => {
      // result verification
      expect(searchedConcursosOf(world).map((concurso) => concurso.titulo)).not.toContain(
        "Estrada Municipal Antiga",
      );
    })
    .scenario("Com um só prazo conhecido, o concurso de prazo desconhecido vem depois dele")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }) => {
      for (const row of table) {
        world.discovery.concurso(row["concurso"]!).deadline = lisbonDeadlineOf(
          row["prazo de entrega"]!,
        );
        world.discovery.addLote({ concurso: row["concurso"]!, numero: 1, place: marrazes });
      }
    })
    .when(
      "o assistente pesquisa os concursos abertos, por prazo de entrega, através de «searchLotes»",
    )(async ({ world }: Context) => {
      await world.callTool("searchLotes", { estado: ["aberto"], sort: "deadline" });
    })
    .then(
      "o resultado lista os concursos «Requalificação do Moinho» e «Mercado Municipal de Pombal», por esta ordem",
    )(({ world }: Context) => {
      // result verification
      expect(searchedConcursosOf(world).map((concurso) => concurso.titulo)).toEqual([
        "Requalificação do Moinho",
        "Mercado Municipal de Pombal",
      ]);
    })
    .and("o prazo de «Mercado Municipal de Pombal» não está indicado")(({ world }: Context) => {
      // result verification
      expect(deadlineOf(world, "Mercado Municipal de Pombal")).toBeNull();
    })
    .scenario(
      "Quando o pedido pede uma opinião ou está fora do que sabe fazer, o assistente diz o que não sabe fazer e lista o que sabe fazer",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .when("a Ana pergunta ao assistente «qual é a melhor obra para nós?»")(
      async ({ world }: Context) => {
        await world.ask("qual é a melhor obra para nós?");
      },
    )
    .then("a resposta do assistente diz que não sabe fazer isso")(({ world }: Context) => {
      // result verification
      expect(replyOf(world)).toContain("Não sei fazer isso");
    })
    .and(
      "a resposta do assistente lista o que sabe fazer (pesquisar lotes, encontrar concursos pelo nome, consultar concursos dentro do raio de pesquisa, filtrar, incluindo por locais e por datas, ordenar, abrir e fechar concursos, comparar e selecionar lotes, comentar lotes ou locais, citar excertos, abrir os ecrãs e alterar o perfil da empresa e a categoria de um lote)",
    )(({ world }: Context) => {
      // result verification
      expect(replyOf(world)).toContain(
        "pesquisar lotes, encontrar concursos pelo nome, consultar concursos dentro do raio de pesquisa, filtrar, incluindo por locais e por datas, ordenar, abrir e fechar concursos, comparar e selecionar lotes, comentar lotes ou locais, citar excertos, abrir os ecrãs e alterar o perfil da empresa e a categoria de um lote",
      );
    })
    .scenario(
      "Quando só sabe fazer parte do pedido, o assistente executa essa parte e diz o que não fez",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }) => {
      addConcursos(world, table);
    })
    .when(
      "a Ana pergunta ao assistente «mostra os concursos até 30 km e diz-me qual dá mais lucro»",
    )(async ({ world }: Context) => {
      await world.ask("mostra os concursos até 30 km e diz-me qual dá mais lucro");
    })
    .then("o assistente executa a pesquisa até 30 km")(({ world }: Context) => {
      // result verification
      const [search] = recordedStepsOf(world);

      expect(search?.action).toBe("searchLotes");
      expect(search?.outcome).toBe("applied");
      expect(search?.input).toMatchObject({ distanceKm: 30 });
    })
    .and("a resposta do assistente apresenta o concurso «Escola Básica de Marrazes»")(
      ({ world }: Context) => {
        // result verification
        expect(replyOf(world)).toContain("Escola Básica de Marrazes");
      },
    )
    .and("a resposta do assistente diz que não consegue calcular qual dá mais lucro")(
      ({ world }: Context) => {
        // result verification
        expect(replyOf(world)).toContain("Não consigo calcular qual dá mais lucro");
      },
    )
    .run({ includeTags: ["@backend"] });
}

// Each adapter has its own store, so the scenarios run on both.
describe("Assistant guidance: in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});

describe("Assistant guidance: Drizzle LoteRepository on the disposable database", () => {
  bind(() => DatabaseLoteStore.create());
});
