import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LoteComparison } from "../../../src/shared/modules/discovery/discovery.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore } from "../../support/discoveryWorld.js";

const MARRAZES = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const ESCOLA = "Escola Básica de Marrazes";
const MOINHO = "Requalificação do Moinho";

async function comparedBy(world: DiscoveryWorld, company = world.company) {
  const outcome = await (
    await world.getComparisonUseCase()
  ).execute(
    { company, now: world.now },
    LoteComparison.make([world.loteIdOf(ESCOLA), world.loteIdOf(MOINHO)]),
  );

  if (!outcome.isOk) throw new Error("The comparison did not open.");

  return outcome.value.map(({ categoria, categoriaOrigem }) => ({ categoria, categoriaOrigem }));
}

function bind(createStore: () => Promise<LoteStore>) {
  let store: LoteStore | undefined;

  beforeAll(async () => {
    store = await createStore();
  });

  afterAll(async () => {
    await store?.close();
  });

  it("shows the manual categoria of the company that compares, and never another company's", async () => {
    if (store === undefined) throw new Error("The lote store was not created.");

    const world = new DiscoveryWorld(companyInLeiria(50), store);
    const other = companyInLeiria(50, "Outra empresa");

    world.addLote({ concurso: ESCOLA, place: MARRAZES, categoria: "1" });
    world.addLote({ concurso: MOINHO, place: MARRAZES, categoria: "2" });

    await world.setLoteCategoria(ESCOLA, 1, "3");
    await world.setLoteCategoria(MOINHO, 1, "5", other);

    expect(await comparedBy(world)).toEqual([
      { categoria: "3", categoriaOrigem: "manual" },
      { categoria: "2", categoriaOrigem: "cpv" },
    ]);
    expect(await comparedBy(world, other)).toEqual([
      { categoria: "1", categoriaOrigem: "cpv" },
      { categoria: "5", categoriaOrigem: "manual" },
    ]);
  });
}

describe("GetComparisonUseCase on the in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});

describe("GetComparisonUseCase on the Drizzle LoteRepository", () => {
  bind(() => DatabaseLoteStore.create());
});
