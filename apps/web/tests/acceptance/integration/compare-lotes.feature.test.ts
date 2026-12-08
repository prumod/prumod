import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/discovery/compare-lotes.feature";
import {
  DiscoveryView,
  LoteComparison,
  discoveryActions,
  type DiscoveryActionContext,
  type DiscoveryView as DiscoveryViewValue,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  ActionCatalogue,
  type ActionInputPayload,
  type Step,
} from "../../../src/shared/actions/actions.js";
import type { Company } from "../../../src/shared/modules/company/company.js";
import { GuardedTools } from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { ComparisonViewModel } from "../../../src/pages/discovery/viewModels/comparison.viewModel.js";
import { PlaceCatalogue } from "@prumod/shared/places";
import type { CategoriaId } from "@prumod/shared/categorias";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
  winterInstant,
} from "../../support/discoveryWorld.js";
import type { LoteStore } from "../../support/discoveryWorld.js";
import { centsOf } from "../../support/tables.js";

const places = PlaceCatalogue.caop2025();

const MARRAZES = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const POMBAL = { distrito: "Leiria", concelho: "Pombal", freguesia: "Todas" };

// High-value unit tests: GetComparison and the compareLotes and closeComparison view actions
// through the ActionCatalogue, on both adapters of LoteRepository (in-memory and Drizzle). The
// browser suite binds the scenarios without the @backend tag.

type World = {
  world: DiscoveryWorld;
  step?: Step;
};

type Rows = readonly Readonly<Record<string, string>>[];

/** The concursos of each scenario, in the order the Given table lists them. */
const titulosOf = new WeakMap<DiscoveryWorld, string[]>();

/** The two concursos that a scenario compares, as its Given names them. */
const comparadosOf = new WeakMap<DiscoveryWorld, [string, string]>();

/** «14/12/2026 17:00» → the instant Lisbon shows, which in winter is UTC. */
function deadlineOf(text: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(text);

  if (match === null) throw new Error(`Unknown deadline: ${text}`);

  const [, day, month, , hour, minute] = match;

  return winterInstant(Number(day), Number(month), Number(hour), Number(minute));
}

/** A text with every space, such as the no-break space in «412 000 €», as a plain space. */
function plain(text: string | undefined) {
  return text?.replace(/\s/g, " ");
}

function addConcursosWithPlaces(world: DiscoveryWorld, table: Rows) {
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

  titulosOf.set(
    world,
    table.map((row) => row["concurso"]!),
  );
}

/** The lote 1 of each concurso in the table, with the fields the comparison shows. */
function addLotesFromTable(world: DiscoveryWorld, table: Rows) {
  for (const row of table) {
    const concurso = row["concurso"]!;

    world.addLote({
      concurso,
      numero: Number(row["lote"]),
      place: {
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      },
      valorCents: centsOf(row["valor anunciado"]!),
      prazoExecucaoDias: Number(row["prazo de execução"]!.replace(/\D/g, "")),
      // SAFETY: the scenarios name a categoria by its annex I id, which starts its label («1.ª …»).
      categoria: row["categoria"]!.charAt(0) as CategoriaId,
    });

    world.concurso(concurso).plataforma = row["plataforma"]!;
    world.concurso(concurso).deadline = deadlineOf(row["prazo de entrega"]!);
  }
}

/** The comparison the world's view shows, read the way the page reads it, against the scenario's table. */
async function expectComparison(world: DiscoveryWorld, table: Rows) {
  const comparison = await (
    await world.getComparisonUseCase()
  ).execute(
    { company: world.company, now: world.now },
    LoteComparison.make(world.view.search.comparisonLoteIds ?? []),
  );

  if (!comparison.isOk) throw new Error("The comparison did not open.");

  // state verification
  const model = ComparisonViewModel.fromDomain(comparison.value);

  expect(model.columns.map((column) => column.titulo)).toEqual([
    "Escola Básica de Marrazes",
    "Requalificação do Moinho",
  ]);

  for (const row of table) {
    const field = model.rows.find((each) => each.label.toLowerCase() === row["campo"]);

    expect(field, `the comparison has no «${row["campo"]}»`).toBeDefined();

    for (const [index, column] of model.columns.entries()) {
      const cell = field?.cells[index];
      const shown = cell?.warning == null ? cell?.text : `${cell.text} ⚠ ${cell.warning}`;

      expect(plain(shown), `«${row["campo"]}» of «${column.titulo}»`).toBe(
        plain(row[column.titulo]),
      );
    }
  }
}

/** Runs one view action the way the assistant does: through GuardedTools and the catalogue. */
async function runAssistantAction(
  world: DiscoveryWorld,
  name: string,
  input: ActionInputPayload,
): Promise<Step> {
  const listLotes = await world.listLotesUseCase();

  const changeView = await world.changeViewUseCase();

  const catalogue = new ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryViewValue>(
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

function loteIdsOf(world: DiscoveryWorld, titulos: readonly string[]) {
  return titulos.map((titulo) => world.loteIdOf(titulo, 1));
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
      "Comparar dois lotes mostra para cada um o local e a distância, a categoria, o valor, a execução, a entrega e a plataforma",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(({ world }: World) => {
      // state verification
      expect(world.now).toEqual(winterInstant(2, 12, 10, 0));
    })
    .and("que o Prumod tem os lotes:")(({ world }: World, { table }: { table: Rows }) => {
      addLotesFromTable(world, table);
    })
    .when(
      "o catálogo de ações executa «compareLotes» com o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Requalificação do Moinho»",
    )(async ({ world }: World) => ({
      step: await runAssistantAction(world, "compareLotes", {
        loteIds: loteIdsOf(world, ["Escola Básica de Marrazes", "Requalificação do Moinho"]),
      }),
    }))
    .then("o passo termina com o resultado «applied»")(({ step }: World) => {
      // result verification
      expect(step?.outcome).toBe("applied");
    })
    .and("a comparação tem os 2 lotes com:")(({ world }: World, { table }: { table: Rows }) =>
      expectComparison(world, table),
    )
    .scenario(
      "A comparação marca o concurso cujo prazo de entrega terminou e o lote sem valor anunciado",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(({ world }: World) => {
      // state verification
      expect(world.now).toEqual(winterInstant(2, 12, 10, 0));
    })
    .and("que o Prumod tem os lotes:")(({ world }: World, { table }: { table: Rows }) => {
      addLotesFromTable(world, table);
    })
    .when(
      "o catálogo de ações executa «compareLotes» com o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Requalificação do Moinho»",
    )(async ({ world }: World) => ({
      step: await runAssistantAction(world, "compareLotes", {
        loteIds: loteIdsOf(world, ["Escola Básica de Marrazes", "Requalificação do Moinho"]),
      }),
    }))
    .then("o passo termina com o resultado «applied»")(({ step }: World) => {
      // result verification
      expect(step?.outcome).toBe("applied");
    })
    .and("a comparação tem os 2 lotes com:")(({ world }: World, { table }: { table: Rows }) =>
      expectComparison(world, table),
    )
    .scenario("O assistente não compara <n> lotes, porque a comparação aceita 2 a 4")
    .given("que o Prumod tem os concursos:")(({ world }: World, { table }: { table: Rows }) => {
      addConcursosWithPlaces(world, table);
    })
    .when("o catálogo de ações executa «compareLotes» com os primeiros <n> lotes")(
      async ({ world }: World, { rawExample }: { rawExample: Record<string, string> }) => {
        const titulos = titulosOf.get(world) ?? [];
        const loteIds = loteIdsOf(world, titulos.slice(0, Number(rawExample["n"])));

        return { step: await runAssistantAction(world, "compareLotes", { loteIds }) };
      },
    )
    .then("o passo é recusado com o motivo «comparisonSize»")(({ step }: World) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "comparisonSize" });
    })
    .and("nenhuma comparação fica aberta")(({ world }: World) => {
      // state verification
      expect(world.view.search.comparisonLoteIds).toBeUndefined();
    })
    .scenario("Um lote fora do raio não se compara")
    .given(
      "que o Prumod tem o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Biblioteca Municipal de Coimbra», a 62 km",
    )(({ world }: World) => {
      world.addLote({ concurso: "Escola Básica de Marrazes", place: MARRAZES });
      world.addLote({
        concurso: "Biblioteca Municipal de Coimbra",
        place: { kmFromCompany: 62 },
      });
      comparadosOf.set(world, ["Escola Básica de Marrazes", "Biblioteca Municipal de Coimbra"]);
    })
    .when("o catálogo de ações executa «compareLotes» com os dois lotes")(
      async ({ world }: World) => {
        const [one, other] = comparadosOf.get(world)!;

        return {
          step: await runAssistantAction(world, "compareLotes", {
            loteIds: loteIdsOf(world, [one, other]),
          }),
        };
      },
    )
    .then("o passo é recusado com o motivo «outsideRadius»")(({ step }: World) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "outsideRadius" });
    })
    .and("nenhuma comparação fica aberta")(({ world }: World) => {
      // state verification
      expect(world.view.search.comparisonLoteIds).toBeUndefined();
    })
    .scenario(
      "Um filtro que esconde um lote não impede o assistente de o comparar, e a tabela não muda",
    )
    .given(
      "que o Prumod tem o lote 1 de «Escola Básica de Marrazes» e o lote 1 de «Requalificação do Moinho», em Leiria e em Pombal",
    )(({ world }: World) => {
      world.addLote({ concurso: "Escola Básica de Marrazes", place: MARRAZES });
      world.addLote({ concurso: "Requalificação do Moinho", place: POMBAL });
      comparadosOf.set(world, ["Escola Básica de Marrazes", "Requalificação do Moinho"]);
    })
    .and("que a vista atual filtra por distância até 5 km")(({ world }: World) => {
      world.view = DiscoveryView.withFilters(world.view, { distanceKm: 5 }, world.company.radius);
    })
    .when("o catálogo de ações executa «compareLotes» com os dois lotes")(
      async ({ world }: World) => {
        const [one, other] = comparadosOf.get(world)!;

        return {
          step: await runAssistantAction(world, "compareLotes", {
            loteIds: loteIdsOf(world, [one, other]),
          }),
        };
      },
    )
    .then("o passo termina com o resultado «applied»")(({ step }: World) => {
      // result verification
      expect(step?.outcome).toBe("applied");
    })
    .and("a tabela lista só o concurso «Escola Básica de Marrazes»")(async ({ world }: World) => {
      const list = await world.list();

      // state verification
      expect(list.groups.map((group) => group.titulo)).toEqual(["Escola Básica de Marrazes"]);
    })
    .scenario("O assistente fecha a comparação aberta")
    .given(
      "que a comparação do lote 1 de «Escola Básica de Marrazes» e do lote 1 de «Requalificação do Moinho» está aberta",
    )(({ world }: World) => {
      world.view = DiscoveryView.withComparison(
        world.view,
        loteIdsOf(world, ["Escola Básica de Marrazes", "Requalificação do Moinho"]),
      );
    })
    .when("o catálogo de ações executa «closeComparison»")(async ({ world }: World) => ({
      step: await runAssistantAction(world, "closeComparison", {}),
    }))
    .then("o passo termina com o resultado «applied»")(({ step }: World) => {
      // result verification
      expect(step?.outcome).toBe("applied");
    })
    .and("nenhuma comparação fica aberta")(({ world }: World) => {
      // state verification
      expect(world.view.search.comparisonLoteIds).toBeUndefined();
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory LoteRepository, comparing lotes", () => {
  bind(async () => new MemoryLoteStore());
});

describe("The Drizzle LoteRepository, comparing lotes", () => {
  bind(() => DatabaseLoteStore.create());
});
