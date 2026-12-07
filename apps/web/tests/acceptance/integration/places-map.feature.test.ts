import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/discovery/places-map.feature";
import { PlaceCatalogue } from "@prumod/shared/places";
import { DiscoveryView, pathTo } from "../../../src/shared/modules/discovery/discovery.js";
import type { LoteList, PlaceNode } from "../../../src/shared/modules/discovery/discovery.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore } from "../../support/discoveryWorld.js";
import { applyFilters } from "../../support/filters.js";
import { placeIdOf } from "../../support/places.js";

const places = PlaceCatalogue.caop2025();

// High-value unit tests: the places of the map through ListLotesUseCase, with a real RadiusFilter
// and PlaceCatalogue, on both adapters of LoteRepository. The browser suite binds the scenarios
// that have no @backend tag.

type World = { world: DiscoveryWorld };

type Opened = World & { list: LoteList };

type Rows = readonly Readonly<Record<string, string>>[];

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

function addUnplacedLote({ world }: World) {
  world.addLote({
    concurso: "Obra em vários locais",
    numero: 1,
    place: { unplaced: "variosLocais" },
  });
}

/** The «locais» row of a filter table names the places, separated by commas; the rest are filters. */
function applyFilterRows({ world }: World, rows: Rows) {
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
  applyFilterRows({ world }, table);

  return { list: await world.list() };
};

const open = async ({ world }: World) => ({ list: await world.list() });

function nodeOf(list: LoteList, label: string): PlaceNode | undefined {
  return pathTo(list.placeTree, placeIdOf(`concelho de ${label}`))?.at(-1);
}

function allNodes(node: PlaceNode): PlaceNode[] {
  return [node, ...node.children.flatMap(allNodes)];
}

const leafKinds = ["freguesia", "todoConcelho", "freguesiaPorIdentificar"];

function expectConcelhos({ list }: Opened, { table }: { table: Rows }) {
  for (const row of table) {
    const concelho = nodeOf(list, row["concelho"]!);

    // result verification
    expect(concelho?.kind).toBe("concelho");
    expect(concelho?.lotes).toBe(Number(row["lotes"]));

    if (row["ponto dentro do raio"] !== undefined) {
      // result verification
      expect(concelho?.marker?.pointInsideRadius).toBe(row["ponto dentro do raio"] === "sim");
    }
  }
}

function expectNoSpecialMarker({ list }: Opened) {
  const concelhos = allNodes(list.placeTree).filter((node) => node.kind === "concelho");

  // result verification
  expect(concelhos.every((node) => node.marker !== null)).toBe(true);
  expect(concelhos.flatMap((node) => node.children).map((node) => node.kind)).toSatisfy(
    (kinds: string[]) => kinds.every((kind) => leafKinds.includes(kind)),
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

  function requireStore() {
    if (store === undefined) throw new Error("The lote store was not created.");

    return store;
  }

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      () => {
        return { world: new DiscoveryWorld(companyInLeiria(50), requireStore()) };
      },
    )
    .scenario(
      "Os dados dos locais para o mapa trazem cada concelho da árvore com a sua contagem e indicam quando o ponto do concelho fica fora do raio",
    )
    .given("que o Prumod tem os lotes:")(addLotes)
    .and(
      "que o Prumod tem o lote 1 do concurso «Obra em vários locais» com o local «Vários locais»",
    )(addUnplacedLote)
    .when("a Ana abre a descoberta")(open)
    .then("os concelhos da árvore para o mapa incluem:")(expectConcelhos)
    .and(
      "nenhum marcador de concelho inclui os lotes de «Todo o distrito», «Todo o país» nem «Vários locais»",
    )(expectNoSpecialMarker)
    .scenario(
      "As contagens dos concelhos para o mapa respeitam os outros filtros e ignoram o filtro de local",
    )
    .given("que o Prumod tem os lotes:")(addLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("os concelhos da árvore para o mapa incluem:")(expectConcelhos)
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory LoteRepository, the places of the map", () => {
  bind(async () => new MemoryLoteStore());
});

describe("The Drizzle LoteRepository, the places of the map", () => {
  bind(() => DatabaseLoteStore.create());
});
