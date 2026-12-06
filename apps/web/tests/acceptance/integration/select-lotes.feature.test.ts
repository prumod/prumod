import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/discovery/select-lotes.feature";
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  ChangeViewUseCase,
  DiscoveryView,
  discoveryActions,
  type DiscoveryActionContext,
  type SelectionMode,
} from "../../../src/shared/modules/discovery/discovery.js";
import { ActionCatalogue, type Step } from "../../../src/shared/actions/actions.js";
import type { Company } from "../../../src/shared/modules/company/company.js";
import { GuardedTools } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore } from "../../support/discoveryWorld.js";
import { placeIdOf } from "../../support/places.js";

const places = PlaceCatalogue.caop2025();

const MARRAZES = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const MODES = new Map<string, SelectionMode>([
  ["substituir", "replace"],
  ["acrescentar", "add"],
  ["retirar", "remove"],
]);

// High-value unit tests: DiscoveryView, ChangeViewUseCase, ActionCatalogue and GuardedTools
// through their entry points, on both adapters of LoteRepository (in-memory and Drizzle).
// The browser suite binds the scenarios without the @backend tag.

type World = {
  world: DiscoveryWorld;
  step?: Step;
};

type Rows = readonly Readonly<Record<string, string>>[];

function splitNames(text: string): string[] {
  return text.split(", ").map((name) => name.trim());
}

function addConcursosAtMarrazes({ world }: World, { table }: { table: Rows }) {
  for (const row of table) {
    world.addLote({ concurso: row["concurso"]!, place: MARRAZES });
  }
}

function addConcursosWithPlaces({ world }: World, { table }: { table: Rows }) {
  for (const row of table) {
    world.addLote({
      concurso: row["concurso"]!,
      place: {
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      },
    });
  }
}

async function runAssistantTool(
  world: DiscoveryWorld,
  name: string,
  input: Record<string, string | readonly string[]>,
): Promise<Step> {
  const listLotes = await world.listLotesUseCase();

  const changeView = new ChangeViewUseCase({
    listLotes,
    getComparison: await world.getComparisonUseCase(),
  });

  const catalogue = new ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>(
    discoveryActions<Company>(listLotes, places, changeView),
  );

  const tools = new GuardedTools({
    catalogue,
    context: {
      company: world.company,
      actor: { kind: "assistant", userId: "ana" },
      now: world.now,
    },
    view: world.view,
    allowedKinds: ["read", "view"],
  });

  const { step } = await tools.call(name, input);

  world.view = tools.view() ?? world.view;

  return step;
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
      () => ({ world: new DiscoveryWorld(companyInLeiria(50), requireStore()) }),
    )
    .scenario(
      "O assistente altera a seleção de lotes listados em modo substituir, acrescentar e retirar",
    )
    .given(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(addConcursosAtMarrazes)
    .and("que a seleção de lotes atual tem «<antes>»")(
      ({ world }: World, { rawExample }: { rawExample: Record<string, string> }) => {
        const ids = splitNames(rawExample["antes"]!).map((titulo) => world.loteIdOf(titulo));

        world.view = DiscoveryView.withLoteSelection(world.view, ids, "replace");
      },
    )
    .when("o assistente executa a seleção de lotes «<lotes>» em modo «<modo>»")(
      async ({ world }: World, { rawExample }: { rawExample: Record<string, string> }) => {
        const mode = MODES.get(rawExample["modo"]!);

        if (mode === undefined) throw new Error(`Unknown selection mode: ${rawExample["modo"]}`);

        const loteIds = splitNames(rawExample["lotes"]!).map((titulo) => world.loteIdOf(titulo));

        return { step: await runAssistantTool(world, "selectLotes", { loteIds, mode }) };
      },
    )
    .then("o passo de seleção termina com o resultado «applied»")(({ step }: World) => {
      // result verification
      expect(step?.outcome).toBe("applied");
    })
    .and("a seleção de lotes passa a ter «<depois>»")(
      ({ world }: World, { rawExample }: { rawExample: Record<string, string> }) => {
        // state verification
        const expected = splitNames(rawExample["depois"]!).map((titulo) => world.loteIdOf(titulo));

        expect(world.view.selection.loteIds).toEqual(expected);
      },
    )
    .scenario("O assistente recusa selecionar um lote que não está listado")
    .given("que o Prumod tem os concursos:")(addConcursosWithPlaces)
    .and("que a vista atual filtra por distância até 10 km")(({ world }: World) => {
      world.view = DiscoveryView.withFilters(world.view, { distanceKm: 10 }, world.company.radius);
    })
    .when(
      "o assistente executa a seleção do lote 1 de «Mercado Municipal de Pombal» em modo «substituir»",
    )(async ({ world }: World) => {
      const loteId = world.loteIdOf("Mercado Municipal de Pombal", 1);

      return {
        step: await runAssistantTool(world, "selectLotes", {
          loteIds: [loteId],
          mode: "replace",
        }),
      };
    })
    .then("o passo de seleção é recusado com o motivo «notListed»")(({ step }: World) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "notListed" });
    })
    .and("a seleção de lotes continua vazia")(({ world }: World) => {
      // state verification
      expect(world.view.selection.loteIds).toEqual([]);
    })
    .scenario(
      "O assistente recusa atomicamente selecionar uma mistura de lotes listados e não listados, mantendo a seleção anterior",
    )
    .given("que o Prumod tem os concursos:")(addConcursosWithPlaces)
    .and("que a vista atual filtra por distância até 10 km")(({ world }: World) => {
      world.view = DiscoveryView.withFilters(world.view, { distanceKm: 10 }, world.company.radius);
    })
    .and("que a seleção de lotes atual tem «Escola Básica de Marrazes»")(({ world }: World) => {
      world.view = DiscoveryView.withLoteSelection(
        world.view,
        [world.loteIdOf("Escola Básica de Marrazes")],
        "replace",
      );
    })
    .when(
      "o assistente executa a seleção dos lotes «Pavilhão Desportivo, Mercado Municipal de Pombal» em modo «substituir»",
    )(async ({ world }: World) => {
      const loteIds = ["Pavilhão Desportivo", "Mercado Municipal de Pombal"].map((titulo) =>
        world.loteIdOf(titulo),
      );

      return {
        step: await runAssistantTool(world, "selectLotes", { loteIds, mode: "replace" }),
      };
    })
    .then("o passo de seleção é recusado com o motivo «notListed»")(({ world, step }: World) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "notListed" });
      expect(step?.effect).toContain(world.loteIdOf("Mercado Municipal de Pombal"));
    })
    .and("a seleção de lotes continua apenas com «Escola Básica de Marrazes»")(
      ({ world }: World) => {
        // state verification
        expect(world.view.selection.loteIds).toEqual([world.loteIdOf("Escola Básica de Marrazes")]);
      },
    )
    .scenario(
      "Limpar a seleção de lotes pelo assistente esvazia só os lotes e mantém a seleção de locais",
    )
    .given(
      "que o Prumod tem o concurso «Escola Básica de Marrazes» com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(({ world }: World) => {
      world.addLote({ concurso: "Escola Básica de Marrazes", place: MARRAZES });
    })
    .and("que a seleção de lotes atual tem «Escola Básica de Marrazes»")(({ world }: World) => {
      world.view = DiscoveryView.withLoteSelection(
        world.view,
        [world.loteIdOf("Escola Básica de Marrazes")],
        "replace",
      );
    })
    .and("que a seleção de locais atual tem «concelho de Leiria»")(({ world }: World) => {
      world.view = DiscoveryView.withPlaceSelection(
        world.view,
        [placeIdOf("concelho de Leiria")],
        "replace",
      );
    })
    .when("o assistente limpa a seleção de lotes")(async ({ world }: World) => ({
      step: await runAssistantTool(world, "clearSelection", { target: "lotes" }),
    }))
    .then("o passo de limpar seleção termina com o resultado «applied»")(({ step }: World) => {
      // result verification
      expect(step?.outcome).toBe("applied");
    })
    .and("a seleção de lotes fica vazia")(({ world }: World) => {
      // state verification
      expect(world.view.selection.loteIds).toEqual([]);
    })
    .and("a seleção de locais mantém «concelho de Leiria»")(({ world }: World) => {
      // state verification
      expect(world.view.selection.placeIds).toEqual([placeIdOf("concelho de Leiria")]);
    })
    .scenario(
      "Filtrar a lista pelo assistente retira da seleção os lotes que deixam de estar listados",
    )
    .given("que o Prumod tem os concursos:")(addConcursosWithPlaces)
    .and(
      "que a seleção de lotes atual tem «Escola Básica de Marrazes» e «Requalificação do Moinho»",
    )(({ world }: World) => {
      world.view = DiscoveryView.withLoteSelection(
        world.view,
        [world.loteIdOf("Escola Básica de Marrazes"), world.loteIdOf("Requalificação do Moinho")],
        "replace",
      );
    })
    .when("o assistente aplica o filtro de distância até 5 km")(async ({ world }: World) => {
      const listLotes = await world.listLotesUseCase();

      const changeView = new ChangeViewUseCase({
        listLotes,
        getComparison: await world.getComparisonUseCase(),
      });

      const changed = await changeView.execute(
        {
          company: world.company,
          actor: { kind: "assistant", userId: "ana" },
          now: world.now,
          view: world.view,
        },
        { name: "setFilters", input: { distanceKm: 5 } },
      );

      world.view = changed.view;

      return { step: changed.step };
    })
    .then("a seleção de lotes fica apenas com «Escola Básica de Marrazes»")(({ world }: World) => {
      // state verification
      expect(world.view.selection.loteIds).toEqual([world.loteIdOf("Escola Básica de Marrazes")]);
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory LoteRepository, selecting lotes", () => {
  bind(async () => new MemoryLoteStore());
});

describe("The Drizzle LoteRepository, selecting lotes", () => {
  bind(() => DatabaseLoteStore.create());
});
