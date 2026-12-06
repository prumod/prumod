import { categorias } from "@prumod/shared/categorias";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/assistant/assistant-changes-the-view.feature";
import { GuardedTools } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { Alvara } from "../../../src/shared/modules/company/company.js";
import { DiscoveryView } from "../../../src/shared/modules/discovery/discovery.js";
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
import { placeIdOf } from "../../support/places.js";
import { centsOf } from "../../support/tables.js";

// High-value tests of the assistant changing the view (PRD stories 37 and 38): each scenario is a
// request through SendMessageUseCase with the scripted runtime, or a tool call through the guard,
// over the real catalogue, ChangeViewUseCase and RadiusFilter. The request carries the whole view
// and the reply returns the new one. Every scenario runs on both adapters of LoteRepository: the
// in-memory one, and the Drizzle one on the disposable database, read as cairn_web. The browser
// suite binds the scenarios that have no @backend tag.

type Rows = readonly Readonly<Record<string, string>>[];

type Context = { world: GuidanceWorld };

const marrazes: PlaceSeed = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const pombal: PlaceSeed = { distrito: "Leiria", concelho: "Pombal", freguesia: "Todas" };

const at10On22October = ({ world }: Context) => {
  world.now = lisbonInstant("22/10/2026 10:00");
};

const at10On2December = ({ world }: Context) => {
  world.now = lisbonInstant("02/12/2026 10:00");
};

function stepsOf(world: GuidanceWorld) {
  const tools = world.runtime.calls[0]?.tools;

  if (!(tools instanceof GuardedTools)) throw new Error("The scripted runtime ran no guard.");

  return tools.steps();
}

function stepNamed(world: GuidanceWorld, action: string) {
  const found = stepsOf(world).find((step) => step.action === action);

  if (found === undefined) throw new Error(`The assistant ran no step «${action}».`);

  return found;
}

function replyOf(world: GuidanceWorld) {
  if (world.message === undefined) throw new Error("The assistant gave no answer.");

  return plain(world.message.reply);
}

/** The view after the last tool call, or the one the last request answered with. */
function viewOf(world: GuidanceWorld) {
  return world.toolView ?? world.returnedView();
}

/** Concursos of a Given table with places: the optional columns say where each is. */
function addConcursos(world: GuidanceWorld, table: Rows) {
  for (const row of table) {
    world.discovery.addLote({
      concurso: row["concurso"]!,
      numero: 1,
      place: {
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      },
    });
  }
}

/** Concursos of a Given table, each with its lote 1 at the same place. */
function addConcursosAt(world: GuidanceWorld, table: Rows, place: PlaceSeed) {
  for (const row of table) {
    const titulo = row["concurso"]!;
    const entidade = row["entidade adjudicante"];
    const categoria = row["categoria do CPV"];
    const valor = row["valor anunciado"];
    const prazo = row["prazo de entrega"];

    if (entidade !== undefined) world.discovery.concurso(titulo).entidade = entidade;

    if (prazo !== undefined) world.discovery.concurso(titulo).deadline = lisbonDeadlineOf(prazo);

    const lote: Parameters<GuidanceWorld["discovery"]["addLote"]>[0] = {
      concurso: titulo,
      numero: 1,
      place,
    };

    if (categoria !== undefined)
      lote.categoria = categorias.find((each) => each.name === categoria)?.id ?? null;

    if (valor !== undefined) lote.valorCents = centsOf(valor);

    world.discovery.addLote(lote);
  }
}

function addConcursoAt(world: GuidanceWorld, titulo: string, place: PlaceSeed) {
  world.discovery.addLote({ concurso: titulo, numero: 1, place });
}

function loteIdsOf(world: GuidanceWorld, titulos: readonly string[]) {
  return titulos.map((titulo) => world.discovery.loteIdOf(titulo, 1));
}

function selectLotes(world: GuidanceWorld, titulos: readonly string[]) {
  world.discovery.view = DiscoveryView.withLoteSelection(
    world.discovery.view,
    loteIdsOf(world, titulos),
    "replace",
  );
}

function distanceFilterAt(world: GuidanceWorld, km: number) {
  world.discovery.view = DiscoveryView.withFilters(
    world.discovery.view,
    { distanceKm: km },
    world.discovery.company.radius,
  );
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
    .scenario("O assistente filtra a tabela pelo mesmo filtro de distância que a pessoa usa")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }: { table: Rows }) => {
      addConcursos(world, table);
    })
    .when("a Ana pede ao assistente «mostra só os concursos até 10 km»")(
      async ({ world }: Context) => {
        await world.ask("mostra só os concursos até 10 km");
      },
    )
    .then("o passo «setFilters» tem o tipo «view» e termina com o resultado «applied»")(
      ({ world }: Context) => {
        // result verification
        const step = stepNamed(world, "setFilters");

        expect(step.kind).toBe("view");
        expect(step.outcome).toBe("applied");
      },
    )
    .and("a vista devolvida filtra por distância até 10 km")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.distanceKm).toBe(10);
    })
    .and("a tabela da vista devolvida lista só o concurso «Escola Básica de Marrazes»")(
      async ({ world }: Context) => {
        // state verification
        expect(await world.tableOf(world.returnedView())).toEqual(["Escola Básica de Marrazes"]);
      },
    )
    .and("a resposta do assistente diz que a tabela mostra 1 concurso (1 lote)")(
      ({ world }: Context) => {
        // result verification
        expect(replyOf(world)).toContain("1 concurso (1 lote)");
      },
    )
    .scenario(
      "O assistente limita ao raio da empresa o filtro de distância que o pedido ultrapassa",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      addConcursoAt(world, "Mercado Municipal de Pombal", pombal);
    })
    .when("a Ana pede ao assistente «mostra só as obras até 80 km»")(async ({ world }: Context) => {
      await world.ask("mostra só as obras até 80 km");
    })
    .then("o passo «setFilters» termina com o resultado «limited»")(({ world }: Context) => {
      // result verification
      expect(stepNamed(world, "setFilters").outcome).toBe("limited");
    })
    .and("a vista devolvida não filtra por distância")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.distanceKm).toBeUndefined();
    })
    .and("a resposta do assistente diz que o raio da empresa é 50 km")(({ world }: Context) => {
      // result verification
      expect(replyOf(world)).toContain("raio de 50 km");
    })
    .scenario("O assistente filtra por valor, entidade adjudicante e categoria como a pessoa")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que a empresa tem o alvará:")(({ world }: Context, { table }: { table: Rows }) => {
      world.discovery.setAlvara(
        Alvara.make(
          table.map((row) => ({
            subcategoria: row["subcategoria"]!,
            classe: Number(row["classe"]),
          })),
        ),
      );
    })
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }: { table: Rows }) => {
      addConcursosAt(world, table, marrazes);
    })
    .when(
      "o assistente filtra a tabela por «setFilters» com o valor entre 100 000 € e 300 000 €, a entidade adjudicante «Município de Leiria» e a categoria «1.ª Edifícios e património construído»",
    )(async ({ world }: Context) => {
      await world.callTool("setFilters", {
        valor: { min: 100_000, max: 300_000 },
        entidades: ["Município de Leiria"],
        categorias: ["1.ª Edifícios e património construído"],
      });
    })
    .then("o passo «setFilters» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(world.step?.action).toBe("setFilters");
      expect(world.step?.outcome).toBe("applied");
    })
    .and(
      "a vista devolvida filtra por valor entre 100 000 € e 300 000 €, pela entidade adjudicante «Município de Leiria» e pela categoria «1.ª Edifícios e património construído»",
    )(({ world }: Context) => {
      // state verification
      const { search } = viewOf(world);

      expect(search.valor).toEqual({ min: 100_000, max: 300_000 });
      expect(search.entidadeIds).toEqual([world.discovery.entidadeIdOf("Município de Leiria")]);
      expect(search.categorias).toEqual(["1"]);
    })
    .and("a tabela da vista devolvida lista só o concurso «Requalificação do Largo da Igreja»")(
      async ({ world }: Context) => {
        // state verification
        expect(await world.tableOf(viewOf(world))).toEqual(["Requalificação do Largo da Igreja"]);
      },
    )
    .scenario("O assistente limpa os filtros e mantém a ordem")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(({ world }: Context) => {
      addConcursoAt(world, "Escola Básica de Marrazes", marrazes);
    })
    .and("que a vista atual filtra por distância até 10 km")(({ world }: Context) => {
      distanceFilterAt(world, 10);
    })
    .and("que a vista atual está ordenada por prazo de entrega")(({ world }: Context) => {
      world.discovery.view = DiscoveryView.withSort(world.discovery.view, "deadline");
    })
    .when("a Ana pede ao assistente «limpa os filtros»")(async ({ world }: Context) => {
      await world.ask("limpa os filtros");
    })
    .then("o passo «clearFilters» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(stepNamed(world, "clearFilters").outcome).toBe("applied");
    })
    .and("a vista devolvida não filtra por distância")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.distanceKm).toBeUndefined();
    })
    .and("a vista devolvida filtra por estado «Aberto»")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).search.estado).toEqual(["aberto"]);
    })
    .and("a vista devolvida está ordenada por prazo de entrega")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.sort).toBe("deadline");
    })
    .scenario("O assistente filtra por locais e esvazia a seleção de locais")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }: { table: Rows }) => {
      addConcursos(world, table);
    })
    .and("que a seleção de locais atual tem «concelho de Pombal»")(({ world }: Context) => {
      world.discovery.view = DiscoveryView.withPlaceSelection(
        world.discovery.view,
        [placeIdOf("concelho de Pombal")],
        "replace",
      );
    })
    .when(
      "o assistente filtra a tabela por locais através de «filterByPlaces» com «concelho de Pombal»",
    )(async ({ world }: Context) => {
      await world.callTool("filterByPlaces", { places: ["concelho de Pombal"] });
    })
    .then("o passo «filterByPlaces» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(world.step?.action).toBe("filterByPlaces");
      expect(world.step?.outcome).toBe("applied");
    })
    .and("a vista devolvida filtra pelo local «concelho de Pombal»")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).search.placeIds).toEqual([placeIdOf("concelho de Pombal")]);
    })
    .and("a tabela da vista devolvida lista só o concurso «Mercado Municipal de Pombal»")(
      async ({ world }: Context) => {
        // state verification
        expect(await world.tableOf(viewOf(world))).toEqual(["Mercado Municipal de Pombal"]);
      },
    )
    .and("a seleção de locais da vista devolvida fica vazia")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).selection.placeIds).toEqual([]);
    })
    .scenario("O assistente filtra por locais pelo nome, sem precisar do código")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }: { table: Rows }) => {
      addConcursos(world, table);
    })
    .when(
      "o assistente filtra a tabela por locais através de «filterByPlaces» com o nome «Marrazes e Barosa»",
    )(async ({ world }: Context) => {
      await world.callTool("filterByPlaces", { places: ["Marrazes e Barosa"] });
    })
    .then("o passo «filterByPlaces» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(world.step?.outcome).toBe("applied");
    })
    .and("a vista devolvida filtra pelo local «freguesia de Marrazes e Barosa»")(
      ({ world }: Context) => {
        // state verification
        expect(viewOf(world).search.placeIds).toEqual([
          placeIdOf("freguesia de Marrazes e Barosa"),
        ]);
      },
    )
    .scenario("O assistente recusa um local fora do raio")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      addConcursoAt(world, "Mercado Municipal de Pombal", pombal);
    })
    .when(
      "o assistente filtra a tabela por locais através de «filterByPlaces» com «concelho de Coimbra»",
    )(async ({ world }: Context) => {
      await world.callTool("filterByPlaces", { places: ["concelho de Coimbra"] });
    })
    .then("o passo «filterByPlaces» é recusado com o motivo «outsideRadius»")(
      ({ world }: Context) => {
        // result verification
        expect(world.step?.outcome).toBe("refused");
        expect(world.step?.reason).toBe("outsideRadius");
      },
    )
    .and("a vista devolvida não filtra por locais")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).search.placeIds).toEqual([]);
    })
    .scenario("O assistente recusa um local que não existe")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      addConcursoAt(world, "Mercado Municipal de Pombal", pombal);
    })
    .when(
      "o assistente filtra a tabela por locais através de «filterByPlaces» com «concelho de Atlântida»",
    )(async ({ world }: Context) => {
      await world.callTool("filterByPlaces", { places: ["concelho de Atlântida"] });
    })
    .then("o passo «filterByPlaces» é recusado com o motivo «invalidInput»")(
      ({ world }: Context) => {
        // result verification
        expect(world.step?.outcome).toBe("refused");
        expect(world.step?.reason).toBe("invalidInput");
      },
    )
    .and("a vista devolvida não filtra por locais")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).search.placeIds).toEqual([]);
    })
    .scenario(
      "O assistente recusa um código de local malformado, mesmo que comece por um código que existe",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      addConcursoAt(world, "Mercado Municipal de Pombal", pombal);
    })
    .when(
      "o assistente filtra a tabela por locais através de «filterByPlaces» com o código «1009:bogus»",
    )(async ({ world }: Context) => {
      await world.callTool("filterByPlaces", { places: ["1009:bogus"] });
    })
    .then("o passo «filterByPlaces» é recusado com o motivo «invalidInput»")(
      ({ world }: Context) => {
        // result verification
        expect(world.step?.outcome).toBe("refused");
        expect(world.step?.reason).toBe("invalidInput");
      },
    )
    .and("a vista devolvida não filtra por locais")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).search.placeIds).toEqual([]);
    })
    .scenario("O assistente retira o filtro de locais com uma lista vazia")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }: { table: Rows }) => {
      addConcursos(world, table);
    })
    .and("que a vista atual filtra pelo local «concelho de Pombal»")(({ world }: Context) => {
      world.discovery.view = DiscoveryView.filterByPlaces(world.discovery.view, [
        placeIdOf("concelho de Pombal"),
      ]);
    })
    .when("o assistente retira o filtro de locais através de «filterByPlaces»")(
      async ({ world }: Context) => {
        await world.callTool("filterByPlaces", { places: [] });
      },
    )
    .then("o passo «filterByPlaces» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(world.step?.outcome).toBe("applied");
    })
    .and("a vista devolvida não filtra por locais")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).search.placeIds).toEqual([]);
    })
    .and("a tabela da vista devolvida lista os concursos por esta ordem:")(
      async ({ world }: Context, { table }: { table: Rows }) => {
        // state verification
        expect(await world.tableOf(viewOf(world))).toEqual(table.map((row) => row["concurso"]));
      },
    )
    .scenario("O assistente recusa uma entidade adjudicante que o nome não distingue")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }: { table: Rows }) => {
      addConcursosAt(world, table, marrazes);
    })
    .when("o assistente filtra a tabela por «setFilters» com a entidade adjudicante «Município»")(
      async ({ world }: Context) => {
        await world.callTool("setFilters", { entidades: ["Município"] });
      },
    )
    .then("o passo «setFilters» é recusado com o motivo «ambiguous»")(({ world }: Context) => {
      // result verification
      expect(world.step?.outcome).toBe("refused");
      expect(world.step?.reason).toBe("ambiguous");
    })
    .and("a vista devolvida não filtra por nenhuma entidade adjudicante")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).search.entidadeIds).toEqual([]);
    })
    .scenario("O que a pessoa selecionou não chega ao modelo nos resultados das ações")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }: { table: Rows }) => {
      addConcursosAt(world, table, marrazes);
    })
    .and("que a seleção de lotes atual tem «Escola Básica de Marrazes»")(({ world }: Context) => {
      selectLotes(world, ["Escola Básica de Marrazes"]);
    })
    .and("que a seleção de locais atual tem «concelho de Pombal»")(({ world }: Context) => {
      world.discovery.view = DiscoveryView.withPlaceSelection(
        world.discovery.view,
        [placeIdOf("concelho de Pombal")],
        "replace",
      );
    })
    .when(
      "o assistente ordena a tabela por prazo de entrega, limpa a seleção de locais e acrescenta o lote 1 de «Pavilhão Desportivo» à seleção",
    )(async ({ world }: Context) => {
      await world.callTools([
        { name: "setSort", input: { sort: "deadline" } },
        { name: "clearSelection", input: { target: "places" } },
        {
          name: "selectLotes",
          input: { loteIds: loteIdsOf(world, ["Pavilhão Desportivo"]), mode: "add" },
        },
      ]);
    })
    .then(
      "nenhum resultado dessas ações diz que o lote 1 de «Escola Básica de Marrazes» ou o local «concelho de Pombal» estão selecionados",
    )(({ world }: Context) => {
      // result verification
      const read = JSON.stringify(world.results);

      expect(world.results).toHaveLength(3);
      // A listing summary names the lotes the table lists, selected or not; no result says which are selected.
      expect(read).not.toMatch(/select/i);
      expect(read).not.toContain(placeIdOf("concelho de Pombal"));
    })
    .and(
      "a seleção de lotes da vista devolvida tem «Escola Básica de Marrazes» e «Pavilhão Desportivo»",
    )(({ world }: Context) => {
      // state verification
      expect(viewOf(world).selection.loteIds).toEqual(
        loteIdsOf(world, ["Escola Básica de Marrazes", "Pavilhão Desportivo"]),
      );
    })
    .and("a seleção de locais da vista devolvida fica vazia")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).selection.placeIds).toEqual([]);
    })
    .scenario("O assistente retira da seleção o que a vista não lista antes de a mudar")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(({ world }: Context) => {
      addConcursoAt(world, "Escola Básica de Marrazes", marrazes);
    })
    .and(
      "que o Prumod tem o concurso «Biblioteca Municipal de Coimbra» com o lote 1 a 62 km da empresa",
    )(({ world }: Context) => {
      world.discovery.addLote({
        concurso: "Biblioteca Municipal de Coimbra",
        numero: 1,
        place: { kmFromCompany: 62 },
      });
    })
    .and("que a seleção de lotes atual tem «Biblioteca Municipal de Coimbra»")(
      ({ world }: Context) => {
        selectLotes(world, ["Biblioteca Municipal de Coimbra"]);
      },
    )
    .and("que a seleção de locais atual tem «concelho de Coimbra»")(({ world }: Context) => {
      world.discovery.view = DiscoveryView.withPlaceSelection(
        world.discovery.view,
        [placeIdOf("concelho de Coimbra")],
        "replace",
      );
    })
    .when("a Ana pede ao assistente «mostra o perfil da empresa»")(async ({ world }: Context) => {
      await world.ask("mostra o perfil da empresa");
    })
    .then("a seleção de lotes da vista devolvida fica vazia")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().selection.loteIds).toEqual([]);
    })
    .and("a seleção de locais da vista devolvida fica vazia")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().selection.placeIds).toEqual([]);
    })
    .scenario("O assistente diz quando o intervalo de valor está invertido e não foi aplicado")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(({ world }: Context) => {
      addConcursoAt(world, "Escola Básica de Marrazes", marrazes);
    })
    .when("o assistente filtra a tabela por «setFilters» com o valor entre 500 000 € e 100 000 €")(
      async ({ world }: Context) => {
        await world.callTool("setFilters", { valor: { min: 500_000, max: 100_000 } });
      },
    )
    .then("o resultado do passo diz que o valor não foi aplicado")(({ world }: Context) => {
      // result verification
      expect(world.result).toMatchObject({ valorApplied: false });
      expect(world.step?.effect).toContain("valor");
    })
    .scenario(
      "O resultado de um filtro de distância sem efeito diz quantos concursos a tabela lista",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(({ world }: Context) => {
      addConcursoAt(world, "Escola Básica de Marrazes", marrazes);
    })
    .when("o assistente filtra a tabela por «setFilters» com a distância de 80 km")(
      async ({ world }: Context) => {
        await world.callTool("setFilters", { distanceKm: 80 });
      },
    )
    .then("o resultado do passo diz que a tabela lista 1 concurso com 1 lote")(
      ({ world }: Context) => {
        // result verification
        expect(world.result).toMatchObject({ totalConcursos: 1, totalLotes: 1 });
        expect(world.step?.effect).toContain("1 concurso (1 lote)");
      },
    )
    .scenario("Abrir um concurso devolve ao assistente os dados do concurso")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      addConcursoAt(world, "Mercado Municipal de Pombal", pombal);
    })
    .when("o assistente abre o concurso «Mercado Municipal de Pombal» através de «openConcurso»")(
      async ({ world }: Context) => {
        await world.callTool("openConcurso", {
          concursoId: world.discovery.idOf("Mercado Municipal de Pombal"),
        });
      },
    )
    .then("o resultado do passo traz o lote 1 do concurso «Mercado Municipal de Pombal»")(
      ({ world }: Context) => {
        // result verification
        expect(world.result).toMatchObject({
          titulo: "Mercado Municipal de Pombal",
          lotes: [{ loteId: world.discovery.loteIdOf("Mercado Municipal de Pombal", 1) }],
        });
      },
    )
    .scenario("Comparar lotes devolve ao assistente as linhas da comparação")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }: { table: Rows }) => {
      addConcursosAt(world, table, marrazes);
    })
    .when(
      "o assistente compara o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Pavilhão Desportivo» através de «compareLotes»",
    )(async ({ world }: Context) => {
      await world.callTool("compareLotes", {
        loteIds: loteIdsOf(world, ["Escola Básica de Marrazes", "Pavilhão Desportivo"]),
      });
    })
    .then("o resultado do passo traz as linhas da comparação por esta ordem:")(
      ({ world }: Context, { table }: { table: Rows }) => {
        // result verification
        const rows = world.result?.["linhas"];

        expect(Array.isArray(rows) ? rows : []).toMatchObject(
          table.map((row) => ({ concurso: row["concurso"] })),
        );
      },
    )
    .scenario("O assistente ordena a tabela pelo prazo de entrega")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }: { table: Rows }) => {
      addConcursosAt(world, table, marrazes);
    })
    .when("a Ana pede ao assistente «ordena por prazo de entrega»")(async ({ world }: Context) => {
      await world.ask("ordena por prazo de entrega");
    })
    .then("o passo «setSort» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(stepNamed(world, "setSort").outcome).toBe("applied");
    })
    .and("a vista devolvida está ordenada por prazo de entrega")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.sort).toBe("deadline");
    })
    .and("a tabela da vista devolvida lista os concursos por esta ordem:")(
      async ({ world }: Context, { table }: { table: Rows }) => {
        // state verification
        expect(await world.tableOf(world.returnedView())).toEqual(
          table.map((row) => row["concurso"]),
        );
      },
    )
    .scenario("O assistente mantém a seleção da pessoa ao mudar a ordem")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }: { table: Rows }) => {
      addConcursosAt(world, table, marrazes);
    })
    .and("que a seleção de lotes atual tem «Escola Básica de Marrazes»")(({ world }: Context) => {
      selectLotes(world, ["Escola Básica de Marrazes"]);
    })
    .when("a Ana pede ao assistente «ordena por prazo de entrega»")(async ({ world }: Context) => {
      await world.ask("ordena por prazo de entrega");
    })
    .then("a seleção de lotes da vista devolvida tem «Escola Básica de Marrazes»")(
      ({ world }: Context) => {
        // state verification
        expect(world.returnedView().selection.loteIds).toEqual(
          loteIdsOf(world, ["Escola Básica de Marrazes"]),
        );
      },
    )
    .scenario(
      "Os prazos mais urgentes filtram por «Aberto», ordenam a tabela por prazo de entrega e selecionam os lotes dos primeiros concursos",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }: { table: Rows }) => {
      addConcursosAt(world, table, marrazes);
    })
    .when("a Ana pede ao assistente «os 2 prazos mais urgentes»")(async ({ world }: Context) => {
      await world.ask("os 2 prazos mais urgentes");
    })
    .then("a vista devolvida filtra por estado «Aberto»")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.estado).toEqual(["aberto"]);
    })
    .and("a vista devolvida está ordenada por prazo de entrega")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.sort).toBe("deadline");
    })
    .and(
      "a seleção de lotes da vista devolvida tem «Requalificação do Moinho» e «Requalificação da Escola Básica de Marrazes»",
    )(({ world }: Context) => {
      // state verification
      expect(world.returnedView().selection.loteIds).toEqual(
        loteIdsOf(world, [
          "Requalificação do Moinho",
          "Requalificação da Escola Básica de Marrazes",
        ]),
      );
    })
    .scenario(
      "Os prazos mais urgentes ignoram os filtros que a pessoa tinha, para que a tabela liste os lotes selecionados",
    )
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }: { table: Rows }) => {
      for (const row of table) {
        world.discovery.concurso(row["concurso"]!).deadline = lisbonDeadlineOf(
          row["prazo de entrega"]!,
        );
      }

      addConcursos(world, table);
    })
    .and("que a vista atual filtra por distância até 10 km")(({ world }: Context) => {
      distanceFilterAt(world, 10);
    })
    .when("a Ana pede ao assistente «os 2 prazos mais urgentes»")(async ({ world }: Context) => {
      await world.ask("os 2 prazos mais urgentes");
    })
    .then("a vista devolvida não filtra por distância")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.distanceKm).toBeUndefined();
    })
    .and(
      "a seleção de lotes da vista devolvida tem «Requalificação do Moinho» e «Requalificação da Escola Básica de Marrazes»",
    )(({ world }: Context) => {
      // state verification
      expect(world.returnedView().selection.loteIds).toEqual(
        loteIdsOf(world, [
          "Requalificação do Moinho",
          "Requalificação da Escola Básica de Marrazes",
        ]),
      );
    })
    .scenario("O assistente abre o concurso que o nome identifica")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      addConcursoAt(world, "Mercado Municipal de Pombal", pombal);
    })
    .when("a Ana pede ao assistente «abre o mercado de Pombal»")(async ({ world }: Context) => {
      await world.ask("abre o mercado de Pombal");
    })
    .then(
      "o assistente executa o passo «findConcurso» e depois o passo «openConcurso» com o resultado «applied»",
    )(({ world }: Context) => {
      // result verification
      expect(stepsOf(world).map((step) => step.action)).toEqual(["findConcurso", "openConcurso"]);
      expect(stepNamed(world, "openConcurso").outcome).toBe("applied");
    })
    .and("a vista devolvida tem aberto o concurso «Mercado Municipal de Pombal»")(
      ({ world }: Context) => {
        // state verification
        expect(world.returnedView().search.consultaId).toBe(
          world.discovery.idOf("Mercado Municipal de Pombal"),
        );
      },
    )
    .scenario("Quando o nome corresponde a vários concursos, o assistente não abre nenhum")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }: { table: Rows }) => {
      addConcursos(world, table);
    })
    .when("a Ana pede ao assistente «abre o mercado de Pombal»")(async ({ world }: Context) => {
      await world.ask("abre o mercado de Pombal");
    })
    .then("o assistente não executa nenhum passo «openConcurso»")(({ world }: Context) => {
      // result verification
      expect(stepsOf(world).map((step) => step.action)).not.toContain("openConcurso");
    })
    .and("a vista devolvida não tem nenhum concurso aberto")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.consultaId).toBeUndefined();
    })
    .scenario("O assistente abre um concurso que a vista atual não lista, e a tabela não muda")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }: { table: Rows }) => {
      addConcursos(world, table);
    })
    .and("que a vista atual filtra por distância até 10 km")(({ world }: Context) => {
      distanceFilterAt(world, 10);
    })
    .when("a Ana pede ao assistente «abre o mercado de Pombal»")(async ({ world }: Context) => {
      await world.ask("abre o mercado de Pombal");
    })
    .then(
      "o passo «findConcurso» devolve o candidato «Mercado Municipal de Pombal» indicando que não está listado",
    )(async ({ world }: Context) => {
      // result verification
      const [found] = await world.toolResults("findConcurso");

      expect(found).toMatchObject({
        inside: [{ titulo: "Mercado Municipal de Pombal", listado: false }],
      });
    })
    .and("a vista devolvida tem aberto o concurso «Mercado Municipal de Pombal»")(
      ({ world }: Context) => {
        // state verification
        expect(world.returnedView().search.consultaId).toBe(
          world.discovery.idOf("Mercado Municipal de Pombal"),
        );
      },
    )
    .and("a tabela da vista devolvida lista só o concurso «Escola Básica de Marrazes»")(
      async ({ world }: Context) => {
        // state verification
        expect(await world.tableOf(world.returnedView())).toEqual(["Escola Básica de Marrazes"]);
      },
    )
    .scenario("O assistente não abre um concurso fora do raio")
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
    .when(
      "o assistente abre o concurso «Biblioteca Municipal de Coimbra» através de «openConcurso»",
    )(async ({ world }: Context) => {
      await world.callTool("openConcurso", {
        concursoId: world.discovery.idOf("Biblioteca Municipal de Coimbra"),
      });
    })
    .then("o passo «openConcurso» é recusado com o motivo «outsideRadius»")(
      ({ world }: Context) => {
        // result verification
        expect(world.step?.action).toBe("openConcurso");
        expect(world.step?.outcome).toBe("refused");
        expect(world.step?.reason).toBe("outsideRadius");
      },
    )
    .and("a vista devolvida não tem nenhum concurso aberto")(({ world }: Context) => {
      // state verification
      expect(viewOf(world).search.consultaId).toBeUndefined();
    })
    .scenario("O assistente fecha o concurso em consulta")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem o concurso «Mercado Municipal de Pombal» com o lote 1 em Leiria, Pombal, Todas",
    )(({ world }: Context) => {
      addConcursoAt(world, "Mercado Municipal de Pombal", pombal);
    })
    .and("que a vista atual tem aberto o concurso «Mercado Municipal de Pombal»")(
      ({ world }: Context) => {
        world.discovery.view = DiscoveryView.openConcurso(
          world.discovery.view,
          world.discovery.idOf("Mercado Municipal de Pombal"),
        );
      },
    )
    .when("a Ana pede ao assistente «fecha o concurso»")(async ({ world }: Context) => {
      await world.ask("fecha o concurso");
    })
    .then("o passo «closeConcurso» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(stepNamed(world, "closeConcurso").outcome).toBe("applied");
    })
    .and("a vista devolvida não tem nenhum concurso aberto")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.consultaId).toBeUndefined();
    })
    .scenario("O assistente abre o ecrã da empresa")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .when("a Ana pede ao assistente «mostra o perfil da empresa»")(async ({ world }: Context) => {
      await world.ask("mostra o perfil da empresa");
    })
    .then("o passo «openScreen» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(stepNamed(world, "openScreen").outcome).toBe("applied");
    })
    .and("a resposta do assistente devolve o ecrã «empresa»")(({ world }: Context) => {
      // result verification
      expect(world.reply?.screen).toBe("empresa");
    })
    .scenario("O assistente compara dois lotes e a comparação fica na vista devolvida")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: Context, { table }: { table: Rows }) => {
      addConcursosAt(world, table, marrazes);
    })
    .when("a Ana pede ao assistente «compara a Escola e o Pavilhão»")(
      async ({ world }: Context) => {
        await world.ask("compara a Escola e o Pavilhão");
      },
    )
    .then("o passo «compareLotes» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(stepNamed(world, "compareLotes").outcome).toBe("applied");
    })
    .and(
      "a vista devolvida tem aberta a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Pavilhão Desportivo»",
    )(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.comparisonLoteIds).toEqual(
        loteIdsOf(world, ["Escola Básica de Marrazes", "Pavilhão Desportivo"]),
      );
    })
    .scenario("A procura de um concurso diz se está listado na vista atual")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .and("que o Prumod tem os concursos:")(({ world }: Context, { table }: { table: Rows }) => {
      addConcursos(world, table);
    })
    .and("que a vista atual filtra por distância até 10 km")(({ world }: Context) => {
      distanceFilterAt(world, 10);
    })
    .when(
      "o assistente procura o concurso pelo nome «Mercado Municipal de Pombal» através de «findConcurso»",
    )(async ({ world }: Context) => {
      await world.callTool("findConcurso", { name: "Mercado Municipal de Pombal" });
    })
    .then(
      "o resultado devolve o candidato «Mercado Municipal de Pombal» indicando que não está listado",
    )(({ world }: Context) => {
      // result verification
      expect(world.result).toMatchObject({
        inside: [{ titulo: "Mercado Municipal de Pombal", listado: false }],
      });
    })
    .scenario("Um pedido com uma vista forjada é recusado como pedido inválido, e não corrigido")
    .given("que são 10:00 de 22/10/2026, hora de Lisboa")(at10On22October)
    .when("um cliente envia ao assistente um pedido com a vista:")(async ({ world }: Context) => {
      const forged = {
        search: {
          distanceKm: 999_999,
          estado: ["evil"],
          sort: "hacked",
          comparisonLoteIds: Array.from({ length: 5_000 }, () => crypto.randomUUID()),
        },
        selection: { loteIds: [], placeIds: [] },
      };

      world.refused = await world.askWithWireView("mostra tudo", forged);
    })
    .then("o pedido é recusado como inválido")(({ world }: Context) => {
      // result verification
      expect(world.refused?.isOk).toBe(false);
      expect(world.refused?.isOk ? undefined : world.refused?.error._tag).toBe(
        "InvalidMessageInput",
      );
    })
    .and("o assistente não chega a pesquisar nem a alterar nada")(({ world }: Context) => {
      // state verification
      expect(world.runtime.calls).toHaveLength(0);
    })
    .scenario("Com o modo «Desligado», as ações sobre o que é mostrado aplicam-se logo")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10On2December)
    .and("que a Ana escolheu o modo «Desligado»")(({ world }: Context) => {
      // The mode itself comes with #280; until it is merged, the assistant offers no data action,
      // which is what «Desligado» asks for. #280's binding sets the mode through its preference here.
      world.mode = "Desligado";
    })
    .when("a Ana pede ao assistente «mostra só os concursos até 30 km»")(
      async ({ world }: Context) => {
        await world.ask("mostra só os concursos até 30 km");
      },
    )
    .then("o passo «setFilters» termina com o resultado «applied»")(({ world }: Context) => {
      // result verification
      expect(stepNamed(world, "setFilters").outcome).toBe("applied");
    })
    .and("a vista devolvida filtra por distância até 30 km")(({ world }: Context) => {
      // state verification
      expect(world.returnedView().search.distanceKm).toBe(30);
    })
    .run({ includeTags: ["@backend"] });
}

// Each adapter has its own store, so the scenarios run on both.
describe("The assistant changes the view: in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});

describe("The assistant changes the view: Drizzle LoteRepository on the disposable database", () => {
  bind(() => DatabaseLoteStore.create());
});
