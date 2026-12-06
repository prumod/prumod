import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/recolha/recolha-messages.feature";
import type { RecolhaRun, RecolhaState } from "@prumod/shared/recolha";
import { LoteTableViewModel } from "../../../src/pages/discovery/viewModels/loteTable.viewModel.js";
import type { LoteList } from "../../../src/shared/modules/discovery/discovery.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  InMemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore } from "../../support/discoveryWorld.js";
import { applyFilters } from "../../support/filters.js";
import { isoDate } from "../../support/tables.js";

// High-value unit tests: ListLotesUseCase and LoteTableViewModel through their entry points, on both
// adapters of LoteRepository and RecolhaRepository (the in-memory ones, and the Drizzle ones on the
// disposable database, read as cairn_web). The browser suite binds the scenarios with no @backend tag.

type World = { world: DiscoveryWorld };

type Opened = World & { list: LoteList };

type Rows = readonly Readonly<Record<string, string>>[];

const runs = new Map<string, RecolhaRun | null>([
  ["correu sem concursos", { lastOutcome: "ok", empreitadaAnuncios: 0 }],
  ["correu com concursos", { lastOutcome: "ok", empreitadaAnuncios: 1 }],
  ["falhou", { lastOutcome: "failed", empreitadaAnuncios: 0 }],
  // «ainda não correu» is a date with no run.
  ["ainda não correu", null],
]);

const stateNamed = new Map<RecolhaState, string>([
  ["correuComConcursos", "correu com concursos"],
  ["correuSemConcursos", "correu sem concursos"],
  ["falhou", "falhou"],
  ["aindaNaoCorreu", "ainda não correu"],
]);

function runNamed(estado: string): RecolhaRun | null {
  const run = runs.get(estado);

  if (run === undefined) throw new Error("Unknown estado of a recolha: " + estado);

  return run;
}

const at10 = ({ world }: World) => {
  world.now = new Date(Date.UTC(2026, 11, 2, 10, 0));
};

const setRecolha =
  (publicationDate: string, estado: string) =>
  ({ world }: World) => {
    const run = runNamed(estado);

    if (run !== null) world.recolha(isoDate(publicationDate), run);
  };

const filter = async ({ world }: World, { table }: { table: Rows }) => {
  applyFilters(world, table);

  return { list: await world.list() };
};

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

        return { world: new DiscoveryWorld(companyInLeiria(50), store) };
      },
    )
    .scenario("A listagem devolve o estado da recolha de cada data do intervalo")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a recolha de 01/12/2026 correu com concursos")(
      setRecolha("01/12/2026", "correu com concursos"),
    )
    .and("que a recolha de 02/12/2026 falhou")(setRecolha("02/12/2026", "falhou"))
    .when("a Ana filtra os lotes por:")(filter)
    .then("a listagem dá o estado de cada data:")(({ list }: Opened, { table }) => {
      // result verification
      expect(
        list.recolhas.map((recolha) => [
          recolha.date.split("-").reverse().join("/"),
          stateNamed.get(recolha.state),
        ]),
      ).toEqual(table.map((row) => [row["data"], row["estado"]]));
    })
    .scenario("Um dia mostra a mensagem da sua recolha")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que a recolha de 02/12/2026 <estado>")(({ world }: World, { rawExample }) => {
      const estado = rawExample["estado"];

      if (estado === undefined) throw new Error("The example has no estado.");

      const run = runNamed(estado);

      if (run !== null) world.recolha("2026-12-02", run);
    })
    .when("a Ana filtra os lotes por:")(filter)
    .then("a descoberta mostra a mensagem «<mensagem>»")(({ list }: Opened, { rawExample }) => {
      // result verification
      expect(LoteTableViewModel.fromDomain(list).recolha).toEqual({
        kind: "day",
        text: rawExample["mensagem"],
      });
    })
    .and("a descoberta não mostra «Não há concursos para mostrar»")(({ list }: Opened) => {
      // result verification
      expect(LoteTableViewModel.fromDomain(list).empty).toBeNull();
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory recolha and lote repositories, the recolha messages", () => {
  bind(async () => new InMemoryLoteStore());
});

describe("The Drizzle recolha and lote repositories, the recolha messages", () => {
  bind(() => DatabaseLoteStore.create());
});
