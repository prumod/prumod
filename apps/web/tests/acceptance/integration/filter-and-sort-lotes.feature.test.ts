import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/discovery/filter-and-sort-lotes.feature";
import {
  DiscoveryView,
  defaultSearch,
  discoverySearchSchema,
} from "../../../src/shared/modules/discovery/discovery.js";
import { LoteTableViewModel } from "../../../src/pages/discovery/viewModels/loteTable.viewModel.js";
import type { LoteList } from "../../../src/shared/modules/discovery/discovery.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  InMemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore, PlaceSeed } from "../../support/discoveryWorld.js";
import { applyFilters, deadlineOf, estadosOf } from "../../support/filters.js";
import { isoDate, kilometres } from "../../support/tables.js";

// High-value unit tests: ListLotesUseCase and DiscoveryView through their entry points, with a
// real RadiusFilter and PlaceCatalogue, on both adapters of LoteRepository (the in-memory one,
// and the Drizzle one on the disposable database, read as cairn_web). The browser suite binds the
// scenarios that have no @backend tag.

type World = { world: DiscoveryWorld };

type Opened = World & { list: LoteList };

type Rows = readonly Readonly<Record<string, string>>[];

const searchKeys = new Map([
  ["a distância", "distanceKm"],
  ["a data de publicação", "publicationDate"],
  ["o prazo de entrega", "deadline"],
  ["o estado", "estado"],
]);

function fieldsOf(search: typeof defaultSearch) {
  return new Map<string, unknown>([
    ["distanceKm", search.distanceKm],
    ["publicationDate", search.publicationDate],
    ["deadline", search.deadline],
    ["estado", search.estado],
  ]);
}

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

function urlValue(text: string): Json {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const marrazes = { distrito: "Leiria", concelho: "Leiria", freguesia: "Marrazes e Barosa" };

const unplaced = new Map<string, PlaceSeed>([
  ["Vários locais", { unplaced: "variosLocais" }],
  ["Localização desconhecida", { unplaced: "localizacaoDesconhecida" }],
  ["Todo o distrito", { distrito: "Coimbra", concelho: "Todos", freguesia: "Todas" }],
  ["Todo o país", { distrito: "Todos", concelho: "Todos", freguesia: "Todas" }],
]);

/** Concursos, each with the lote 1 in Marrazes, and the data a column of the table gives them. */
function addConcursos({ world }: World, table: Rows) {
  for (const row of table) {
    world.addLote({ concurso: row["concurso"]!, place: marrazes });

    const concurso = world.concurso(row["concurso"]!);
    const published = row["data de publicação"];
    const deadline = row["prazo de entrega"];
    const intention = row["intenção de cancelamento"];

    if (published !== undefined) concurso.publicationDate = isoDate(published);

    if (deadline !== undefined) concurso.deadline = deadlineOf(deadline);

    if (intention !== undefined) concurso.intencaoCancelamento = intention === "sim";
  }
}

/** Concursos with a lote each, in the place that the row's distrito, concelho and freguesia name. */
function addPlacedConcursos({ world }: World, table: Rows) {
  for (const row of table) {
    world.addLote({
      concurso: row["concurso"]!,
      place: {
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      },
    });
    world.concurso(row["concurso"]!).publicationDate = isoDate(row["data de publicação"]!);
  }
}

function addLotes({ world }: World, table: Rows) {
  for (const row of table) {
    world.addLote({
      concurso: row["concurso"]!,
      numero: Number(row["lote"]),
      place: {
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      },
    });
  }
}

function atDistance(concurso: string, km: string) {
  return ({ world }: World) => {
    world.addLote({ concurso, place: { kmFromCompany: kilometres(km) } });
  };
}

const at10 = ({ world }: World) => {
  world.now = new Date(Date.UTC(2026, 11, 2, 10, 0));
};

const open = async ({ world }: World) => ({ list: await world.list() });

const filter = async ({ world }: World, { table }: { table: Rows }) => {
  applyFilters(world, table);

  return { list: await world.list() };
};

function titles(list: LoteList) {
  return LoteTableViewModel.fromDomain(list).groups.map((group) => group.titulo);
}

function expectOrder({ list }: Opened, { table }: { table: Rows }) {
  // result verification
  expect(titles(list)).toEqual(table.map((row) => row["concurso"]));
}

function expectTitles({ list }: Opened, { rawExample }: { rawExample: Record<string, string> }) {
  // result verification
  expect(titles(list).toSorted()).toEqual(rawExample["concursos"]!.split(", ").toSorted());
}

function expectNotListed(titulo: string) {
  return ({ list }: Opened) => {
    // result verification
    expect(titles(list)).not.toContain(titulo);
  };
}

function expectLote1(titulo: string, distancia: string) {
  return ({ list }: Opened) => {
    // result verification
    const rows = LoteTableViewModel.fromDomain(list).groups.flatMap((group) =>
      group.lotes.map((lote) => [group.titulo, lote.numero, lote.distancia] as const),
    );

    expect(rows).toEqual([[titulo, 1, distancia]]);
  };
}

const expectNone = ({ list }: Opened) => {
  // result verification
  expect(list.count).toBe(0);
};

const expectAppliedDistance = (km: number) => (opened: Opened) => {
  // result verification
  expect(opened.list.filters.distanceKm).toBe(km);
};

const addTable = (context: World, { table }: { table: Rows }) => {
  addLotes(context, table);
};

const addConcursosTable = (context: World, { table }: { table: Rows }) => {
  addConcursos(context, table);
};

function bind(createStore: () => Promise<LoteStore>) {
  let store: LoteStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  const concursosHeader =
    "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:";

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      () => {
        if (store === undefined) throw new Error("The lote store was not created.");

        return { world: new DiscoveryWorld(companyInLeiria(50), store) };
      },
    )
    .scenario(
      "Por omissão só entram os concursos abertos, e os concursos sem prazo indicado também",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(concursosHeader)(addConcursosTable)
    .when("a Ana abre a descoberta")(open)
    .then("a tabela lista os concursos por esta ordem:")(expectOrder)
    .but("a tabela não lista o concurso «Escola Básica de Marrazes»")(
      expectNotListed("Escola Básica de Marrazes"),
    )
    .and("a tabela não lista o concurso «Pavilhão Desportivo»")(
      expectNotListed("Pavilhão Desportivo"),
    )
    .scenario("Marcar outros estados acrescenta os concursos desses estados")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(concursosHeader)(addConcursosTable)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos «<concursos>»")(expectTitles)
    .scenario("Filtrar por distância lista só os lotes até essa distância")
    .given("que o Prumod tem os lotes:")(addTable)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os lotes:")(({ list }: Opened, { table }) => {
      // result verification
      expect(
        LoteTableViewModel.fromDomain(list).groups.flatMap((group) =>
          group.lotes.map((lote) => [group.titulo, String(lote.numero), lote.distancia]),
        ),
      ).toEqual(table.map((row) => [row["concurso"], row["lote"], row["distância"]]));
    })
    .scenario("Um lote a 30,4 km passa o filtro até 30 km, porque a lista o mostra como «30 km»")
    .given("que o Prumod tem o lote 1 do concurso «Obra de teste» a 30,4 km da empresa")(
      atDistance("Obra de teste", "30,4 km"),
    )
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista o lote 1 do concurso «Obra de teste» com a distância «30 km»")(
      expectLote1("Obra de teste", "30 km"),
    )
    .scenario(
      "Um lote a 30,5 km não passa o filtro até 30 km, porque a lista o mostra como «31 km»",
    )
    .given("que o Prumod tem o lote 1 do concurso «Obra de teste» a 30,5 km da empresa")(
      atDistance("Obra de teste", "30,5 km"),
    )
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela não lista nenhum lote")(expectNone)
    .scenario("Pedir uma distância maior do que o raio continua a pesquisar só até ao raio")
    .given("que o Prumod tem o lote 1 do concurso «Obra de teste» a 30 km da empresa")(
      atDistance("Obra de teste", "30 km"),
    )
    .and("que o Prumod tem o lote 1 do concurso «Obra distante» a 62 km da empresa")(
      atDistance("Obra distante", "62 km"),
    )
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista o lote 1 do concurso «Obra de teste» com a distância «30 km»")(
      expectLote1("Obra de teste", "30 km"),
    )
    .and("o filtro de distância aplicado é de 50 km")(expectAppliedDistance(50))
    .scenario("Se o raio da empresa descer abaixo do filtro, o filtro desce com ele")
    .given("que o Prumod tem o lote 1 do concurso «Obra de teste» a 23 km da empresa")(
      atDistance("Obra de teste", "23 km"),
    )
    .and("que o Prumod tem o lote 1 do concurso «Obra distante» a 30 km da empresa")(
      atDistance("Obra distante", "30 km"),
    )
    .and("que o raio de pesquisa da empresa desce para 25 km")(({ world }: World) => {
      world.company = companyInLeiria(25);
    })
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista o lote 1 do concurso «Obra de teste» com a distância «23 km»")(
      expectLote1("Obra de teste", "23 km"),
    )
    .and("o filtro de distância aplicado é de 25 km")(expectAppliedDistance(25))
    .scenario("O filtro de distância não esconde um lote só por lhe faltar a localização")
    .given(
      "que o Prumod tem o lote 1 do concurso «Obra de teste» sem distância, no local «<local>»",
    )(({ world }: World, { rawExample }) => {
      const place = unplaced.get(rawExample["local"]!);

      if (place === undefined) throw new Error("Unknown local: " + rawExample["local"]);

      world.addLote({ concurso: "Obra de teste", place });
    })
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista o lote 1 do concurso «Obra de teste» sem distância")(
      ({ list }: Opened) => {
        // result verification
        expect(
          LoteTableViewModel.fromDomain(list).groups.flatMap((group) =>
            group.lotes.map((lote) => [group.titulo, lote.numero, lote.distancia]),
          ),
        ).toEqual([["Obra de teste", 1, "—"]]);
      },
    )
    .scenario("Filtrar por data de publicação inclui as duas datas, e cada uma é opcional")
    .given(concursosHeader)(addConcursosTable)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos «<concursos>»")(expectTitles)
    .scenario(
      "Filtrar por prazo de entrega inclui o dia das duas datas, e não esconde o concurso sem prazo indicado",
    )
    .given(concursosHeader)(addConcursosTable)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos «<concursos>»")(expectTitles)
    .scenario("Os filtros combinam-se: o que foi publicado hoje até 30 km")
    .given("que o Prumod tem os concursos:")((context: World, { table }) => {
      addPlacedConcursos(context, table);
    })
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos:")(expectOrder)
    .scenario(
      "Ordenar por prazo de entrega põe o prazo mais próximo primeiro e os prazos não indicados no fim",
    )
    .given(concursosHeader)(addConcursosTable)
    .when("a Ana ordena a descoberta por prazo de entrega")(async ({ world }: World) => {
      world.view = DiscoveryView.withSort(world.view, "deadline");

      return { list: await world.list() };
    })
    .then("a tabela lista os concursos por esta ordem:")(expectOrder)
    .scenario("Limpar os filtros repõe os valores por omissão e mantém a ordem")
    .given("que a Ana ordenou a descoberta por prazo de entrega")(({ world }: World) => {
      world.view = DiscoveryView.withSort(world.view, "deadline");
    })
    .and("que a Ana filtrou os lotes por:")(({ world }: World, { table }) => {
      applyFilters(world, table);
    })
    .when("a Ana limpa os filtros")(({ world }: World) => {
      world.view = DiscoveryView.clearFilters(world.view);
    })
    .then("a descoberta fica sem distância, sem datas e só com o estado «Aberto»")(
      ({ world }: World) => {
        // state verification
        const { search } = world.view;

        expect({
          distanceKm: search.distanceKm,
          publicationDate: search.publicationDate,
          deadline: search.deadline,
          estado: search.estado,
        }).toEqual({
          distanceKm: undefined,
          publicationDate: {},
          deadline: {},
          estado: estadosOf("Aberto"),
        });
      },
    )
    .and("a descoberta continua ordenada por prazo de entrega")(({ world }: World) => {
      // state verification
      expect(world.view.search.sort).toBe("deadline");
    })
    .scenario("Um valor mau no endereço cai para o padrão e não afeta a ordem")
    .when(
      "a Ana abre a descoberta por um endereço com <campo> «<valor>» e a ordem por prazo de entrega",
    )(({ world }: World, { rawExample }) => {
      const key = searchKeys.get(rawExample["campo"]!);

      if (key === undefined) throw new Error("Unknown campo: " + rawExample["campo"]);

      // The router hands the schema what the URL says: JSON when it parses, else the text.
      world.view = DiscoveryView.make(
        discoverySearchSchema.parse({ [key]: urlValue(rawExample["valor"]!), sort: "deadline" }),
      );
    })
    .then("a descoberta usa o valor por omissão de <campo>")(({ world }: World, { rawExample }) => {
      const key = searchKeys.get(rawExample["campo"]!);

      // state verification
      expect(fieldsOf(world.view.search).get(key!)).toEqual(fieldsOf(defaultSearch).get(key!));
    })
    .and("a descoberta continua ordenada por prazo de entrega")(({ world }: World) => {
      // state verification
      expect(world.view.search.sort).toBe("deadline");
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory LoteRepository, filtering and sorting", () => {
  bind(async () => new InMemoryLoteStore());
});

describe("The Drizzle LoteRepository, filtering and sorting", () => {
  bind(() => DatabaseLoteStore.create());
});
