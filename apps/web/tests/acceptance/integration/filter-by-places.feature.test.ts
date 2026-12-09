import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/discovery/filter-by-places.feature";
import { PlaceCatalogue } from "@prumod/shared/places";
import { z } from "zod";
import {
  ChangeViewUseCase,
  GetComparisonUseCase,
  GetConcursoUseCase,
  DiscoveryView,
  discoveryActions,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  pathTo,
} from "../../../src/shared/modules/discovery/discovery.js";
import { LoteTableViewModel } from "../../../src/pages/discovery/viewModels/loteTable.viewModel.js";
import type {
  DiscoveryActionContext,
  LoteList,
  PlaceNode,
} from "../../../src/shared/modules/discovery/discovery.js";
import { ActionCatalogue } from "../../../src/shared/actions/actions.js";
import type { ActionInputPayload, Step } from "../../../src/shared/actions/actions.js";
import type { Company } from "../../../src/shared/modules/company/company.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore, PlaceSeed } from "../../support/discoveryWorld.js";
import { applyFilters } from "../../support/filters.js";
import { placeIdOf } from "../../support/places.js";

const places = PlaceCatalogue.caop2025();

// High-value unit tests: ListLotesUseCase, DiscoveryView and the searchLotes action through their
// entry points, with a real RadiusFilter, PlaceFilter and PlaceCatalogue, on both adapters of
// LoteRepository. The browser suite binds the scenarios that have no @backend tag.

type World = { world: DiscoveryWorld };

type Opened = World & { list: LoteList };

type Rows = readonly Readonly<Record<string, string>>[];

const unplaced = new Map<string, PlaceSeed>([["Vários locais", { unplaced: "variosLocais" }]]);

/** The lotes of the table, each with its concurso and its place, as the Dado steps name them. */
function addLotes({ world }: World, { table }: { table: Rows }) {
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

/** The places a «locais» filter row names, separated by commas, and the rest of the filter rows. */
function applyFilterRows(world: DiscoveryWorld, rows: Rows) {
  const locais = rows.find((row) => row["filtro"] === "locais");

  if (locais !== undefined) {
    world.view = DiscoveryView.filterByPlaces(
      world.view,
      locais["valor"]!.split(", ").map(placeIdOf),
    );
  }

  const others = rows.filter((row) => row["filtro"] !== "locais");

  if (others.length > 0) applyFilters(world, others);
}

const filter = async ({ world }: World, { table }: { table: Rows }) => {
  applyFilterRows(world, table);

  return { list: await world.list() };
};

const open = async ({ world }: World) => ({ list: await world.list() });

function titles(list: LoteList) {
  return LoteTableViewModel.fromDomain(list).groups.map((group) => group.titulo);
}

function nodeOf(list: LoteList, id: string): PlaceNode | undefined {
  return pathTo(list.placeTree, id)?.at(-1);
}

function expectOrder({ list }: Opened, { table }: { table: Rows }) {
  // result verification
  expect(titles(list)).toEqual(table.map((row) => row["concurso"]));
}

function expectTitles({ list }: Opened, { rawExample }: { rawExample: Record<string, string> }) {
  // result verification
  expect(titles(list).toSorted()).toEqual(rawExample["concursos"]!.split(", ").toSorted());
}

function expectTree({ list }: Opened, { table }: { table: Rows }) {
  // result verification
  for (const row of table) {
    expect(nodeOf(list, placeIdOf(row["local"]!))?.lotes).toBe(Number(row["lotes"]));
  }
}

function expectNoPlace(label: string) {
  return ({ list }: Opened) => {
    // result verification
    expect(nodeOf(list, placeIdOf(label))).toBeUndefined();
  };
}

function expectConcelhoLeaves(label: string, lotes: number, withLotes: string) {
  return ({ list }: Opened) => {
    // result verification
    const concelho = nodeOf(list, placeIdOf(label));
    const leaves = concelho?.children ?? [];

    expect(concelho?.lotes).toBe(lotes);
    expect(`${leaves.filter((leaf) => leaf.lotes > 0).length} de ${leaves.length}`).toBe(withLotes);
  };
}

function expectNoPlaceFilter({ list }: Opened) {
  // state verification
  expect(list.filters.placeIds).toEqual([]);
}

/** The shape of the listing summary that the searchLotes result gives the assistant. */
const listingSummary = z.object({ concursos: z.array(z.object({ titulo: z.string() })) });

/** The titles of a result payload's concursos, read from the action's own listing summary. */
function titlesOfResult(result: ActionInputPayload) {
  return listingSummary.parse(result).concursos.map((concurso) => concurso.titulo);
}

function bind(createStore: () => Promise<LoteStore>) {
  let store: LoteStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  function requireStore() {
    if (store === undefined) throw new Error("The lote store was not created.");

    return store;
  }

  /** The searchLotes action as the assistant's tools call it, with the lotes the scenario saved. */
  async function assistantSearch(world: DiscoveryWorld, names: string[]) {
    await world.list();

    const listLotes = new ListLotesUseCase({
      lotes: requireStore().repository(),
      recolhas: new InMemoryRecolhaRepositorySpy([]),
      places,
    });

    const catalogue = new ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>(
      discoveryActions<Company>(
        listLotes,
        places,
        new ChangeViewUseCase({
          listLotes,
          getComparison: new GetComparisonUseCase({ lotes: requireStore().repository(), places }),
          getConcurso: new GetConcursoUseCase({ lotes: requireStore().repository(), places }),
          places,
        }),
      ),
    );

    return catalogue.call(
      "searchLotes",
      { company: world.company, actor: { kind: "assistant", userId: "ana" }, now: world.now },
      { places: names },
    );
  }

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      () => {
        return { world: new DiscoveryWorld(companyInLeiria(50), requireStore()) };
      },
    )
    .scenario("A árvore de locais lista os locais dentro do raio, com o número de lotes de cada um")
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("a Ana abre a descoberta")(open)
    .then("a árvore de locais mostra:")(expectTree)
    .but("a árvore de locais não mostra «distrito de Faro»")(expectNoPlace("distrito de Faro"))
    .scenario("Um concelho mostra quantos dos seus locais dentro do raio têm lotes")
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("a Ana abre a descoberta")(open)
    .then(
      "a árvore de locais mostra o concelho de Pombal com 2 lotes e «2 de 19» locais com lotes",
    )(expectConcelhoLeaves("concelho de Pombal", 2, "2 de 19"))
    .scenario(
      "Um local sem lotes aparece na árvore com 0 lotes, quando o filtro de distância o deixa de fora",
    )
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a árvore de locais mostra:")(expectTree)
    .scenario("O filtro de local não muda as contagens da árvore")
    .given("que o Prumod tem os lotes:")(addLotes)
    .and("que a Ana filtrou os lotes por:")(({ world }: World, { table }: { table: Rows }) => {
      applyFilterRows(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then("a árvore de locais mostra:")(expectTree)
    .and("a tabela lista os concursos:")(expectOrder)
    .scenario("Um local escolhido lista os lotes que estão nele ou abaixo dele")
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos «<concursos>»")(expectTitles)
    .scenario("Um lote sem local conhecido não sai com o filtro de local")
    .given("que o Prumod tem o lote 1 do concurso «Obra de teste» com o local «Vários locais»")(
      ({ world }: World) => {
        world.addLote({ concurso: "Obra de teste", place: unplaced.get("Vários locais")! });
      },
    )
    .and("que o Prumod tem os lotes:")(addLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos:")(expectOrder)
    .scenario("Limpar os filtros também retira o filtro de local")
    .given("que o Prumod tem os lotes:")(addLotes)
    .and("que a Ana filtrou os lotes por:")(({ world }: World, { table }: { table: Rows }) => {
      applyFilterRows(world, table);
    })
    .when("a Ana limpa os filtros")(async ({ world }: World) => {
      world.view = DiscoveryView.clearFilters(world.view);

      return { list: await world.list() };
    })
    .then("a tabela lista os concursos:")(expectOrder)
    .and("a descoberta não tem filtro de local")(expectNoPlaceFilter)
    .scenario("Se o raio descer para longe de um local, esse local sai do filtro de local")
    .given("que o Prumod tem os lotes:")(addLotes)
    .and("que a Ana filtrou os lotes por:")(({ world }: World, { table }: { table: Rows }) => {
      applyFilterRows(world, table);
    })
    .and("que o raio de pesquisa da empresa desce para 20 km")(({ world }: World) => {
      world.company = companyInLeiria(20);
    })
    .when("a Ana abre a descoberta")(open)
    .then("a descoberta não tem filtro de local")(expectNoPlaceFilter)
    .and("a tabela lista os concursos:")(expectOrder)
    .scenario("O assistente pesquisa os lotes de um concelho dentro do raio, pelo código do local")
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("o assistente pesquisa os lotes nos locais com os códigos «1015»")(
      async ({ world }: World) => assistantSearch(world, ["1015"]),
    )
    .then("o resultado do assistente lista os concursos:")(
      (
        { step, result }: { step: Step; result: ActionInputPayload },
        { table }: { table: Rows },
      ) => {
        // result verification
        expect(step.outcome).toBe("applied");
        expect(titlesOfResult(result)).toEqual(table.map((row) => row["concurso"]));
      },
    )
    .scenario("O assistente recusa um código de local que não existe")
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("o assistente pesquisa os lotes nos locais com os códigos «9999»")(
      async ({ world }: World) => {
        return assistantSearch(world, ["9999"]);
      },
    )
    .then("o pedido do assistente é recusado por «pedido inválido»")(({ step }: { step: Step }) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "invalidInput" });
    })
    .scenario("O assistente recusa um local que está fora do raio")
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("o assistente pesquisa os lotes nos locais com os códigos «08»")(
      async ({ world }: World) => {
        return assistantSearch(world, ["08"]);
      },
    )
    .then("o pedido do assistente é recusado por «local fora do raio»")(
      ({ step }: { step: Step }) => {
        // result verification
        expect(step).toMatchObject({ outcome: "refused", reason: "outsideRadius" });
      },
    )
    .scenario("O assistente pesquisa os lotes de um local dentro do raio pelo seu nome")
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("o assistente pesquisa os lotes no local «<local>»")(
      async ({ world }: World, { rawExample }: { rawExample: Record<string, string> }) =>
        assistantSearch(world, [rawExample["local"]!]),
    )
    .then("o resultado do assistente lista os concursos «<concursos>»")(
      (
        { step, result }: { step: Step; result: ActionInputPayload },
        { rawExample }: { rawExample: Record<string, string> },
      ) => {
        // result verification
        expect(step.outcome).toBe("applied");
        expect(titlesOfResult(result).sort()).toEqual(rawExample["concursos"]!.split(", ").sort());
      },
    )
    .scenario(
      "O assistente recusa um nome que serve a mais de um local dentro do raio, e diz quais são",
    )
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("o assistente pesquisa os lotes no local «Pombal»")(async ({ world }: World) =>
      assistantSearch(world, ["Pombal"]),
    )
    .then(
      "o pedido do assistente é recusado por «pedido ambíguo», com os locais «concelho de Pombal» e «freguesia de Pombal (concelho de Pombal)»",
    )(({ step }: { step: Step }) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "ambiguous" });
      expect(step.effect).toContain("concelho de Pombal (código 1015)");
      expect(step.effect).toContain("freguesia de Pombal (concelho de Pombal) (código 101509)");
    })
    .scenario("O assistente recusa o nome de um local que não conhece ou que está fora do raio")
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("o assistente pesquisa os lotes no local «<local>»")(
      async ({ world }: World, { rawExample }: { rawExample: Record<string, string> }) =>
        assistantSearch(world, [rawExample["local"]!]),
    )
    .then("o pedido do assistente é recusado por «<motivo>»")(
      ({ step }: { step: Step }, { rawExample }: { rawExample: Record<string, string> }) => {
        const reason = new Map([
          ["pedido inválido", "invalidInput"],
          ["local fora do raio", "outsideRadius"],
        ]).get(rawExample["motivo"]!);

        // result verification
        expect(step).toMatchObject({ outcome: "refused", reason });
      },
    )
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory LoteRepository, filtering by places", () => {
  bind(async () => new MemoryLoteStore());
});

describe("The Drizzle LoteRepository, filtering by places", () => {
  bind(() => DatabaseLoteStore.create());
});
