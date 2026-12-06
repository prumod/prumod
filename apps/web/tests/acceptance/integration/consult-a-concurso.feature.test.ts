import { categorias } from "@prumod/shared/categorias";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/discovery/consult-a-concurso.feature";
import {
  ConcursoPanelViewModel,
  concursoRefusalText,
} from "../../../src/pages/discovery/viewModels/concursoPanel.viewModel.js";
import type { ConcursoOutcome } from "../../../src/shared/modules/discovery/discovery.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
  winterInstant,
} from "../../support/discoveryWorld.js";
import type { AnuncioSeed, LoteStore, PlaceSeed } from "../../support/discoveryWorld.js";
import { deadlineOf } from "../../support/filters.js";
import { centsOf, fields, isoDate, kilometres } from "../../support/tables.js";

// High-value tests: GetConcursoUseCase and the view models through their entry points, with a real
// RadiusFilter and PlaceCatalogue. Every scenario runs on both adapters of LoteRepository: the
// in-memory one, and the Drizzle one on the disposable database, read as cairn_web. The browser
// suite binds the scenarios that have no @backend tag.

type Rows = readonly Readonly<Record<string, string>>[];

type World = { world: DiscoveryWorld };

type Opened = World & { outcome: ConcursoOutcome };

const marrazes: PlaceSeed = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

const at10 = ({ world }: World) => {
  world.now = winterInstant(2, 12, 10, 0);
};

function concursoOf({ outcome }: Opened) {
  if (outcome.outcome !== "shown")
    throw new Error(`The consulta did not open the concurso: ${outcome.reason}`);

  return ConcursoPanelViewModel.fromDomain(outcome.concurso);
}

/** The [label, value] pairs of a two-column table: its first row arrives as the header. */
function pairsOf(rows: Rows): [string, string][] {
  const [first] = rows;

  if (first === undefined) throw new Error("Expected a two-column table.");

  const [label, value] = Object.keys(first);

  if (label === undefined || value === undefined) throw new Error("Expected a two-column table.");

  return [[label, value], ...rows.map((row): [string, string] => [row[label]!, row[value]!])];
}

function factsOf(panel: ConcursoPanelViewModel) {
  return new Map(panel.facts.map((fact) => [fact.label.toLowerCase(), fact.value]));
}

/** The table's «campo» names in the consulta's Portuguese labels of a lote row. */
const loteFieldOf = {
  obra: (row: ConcursoPanelViewModel["lotes"][number]) => row.obra,
  categoria: (row: ConcursoPanelViewModel["lotes"][number]) => row.categoria.nome,
  "valor anunciado": (row: ConcursoPanelViewModel["lotes"][number]) => row.valor,
  "prazo de execução": (row: ConcursoPanelViewModel["lotes"][number]) => row.prazoExecucao,
  distrito: (row: ConcursoPanelViewModel["lotes"][number]) => row.distrito,
  concelho: (row: ConcursoPanelViewModel["lotes"][number]) => row.concelho,
  freguesia: (row: ConcursoPanelViewModel["lotes"][number]) => row.freguesia,
  distância: (row: ConcursoPanelViewModel["lotes"][number]) => row.distancia,
} as const;

type LoteField = keyof typeof loteFieldOf;

function loteOf(panel: ConcursoPanelViewModel, numero: number) {
  const lote = panel.lotes.find((each) => each.numero === numero);

  if (lote === undefined) throw new Error(`The consulta does not list the lote ${numero}.`);

  return lote;
}

function addLotes(world: DiscoveryWorld, table: Rows) {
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

/** The Given that names a concurso's anúncios: the origin, then each alteração, in any order. */
function anunciosOf(table: Rows): AnuncioSeed[] {
  return table.map((row) => ({
    altera: row["tipo"] === "Alteração",
    numero: row["número"] ?? null,
    publicationDate: isoDate(row["data de publicação"]!),
    link: row["ligação"] === "sem ligação" ? null : (row["ligação"] ?? null),
    motivo: row["motivo"] === "" ? null : (row["motivo"] ?? null),
  }));
}

function open(titulo: string) {
  return async ({ world }: World): Promise<Opened> => ({
    world,
    outcome: await world.open(titulo),
  });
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

        return { world: new DiscoveryWorld(companyInLeiria(50), store) };
      },
    )
    .scenario(
      "A consulta mostra os dados do concurso e, em cada lote, o local, a distância, o valor, o prazo de execução e a categoria",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», da entidade «Município de Leiria», publicado em 02/12/2026, com prazo de entrega 14/12/2026 17:00 na plataforma «AcinGov»",
    )(({ world }: World) => {
      const concurso = world.concurso("Requalificação da Escola Básica de Marrazes");

      concurso.entidade = "Município de Leiria";
      concurso.publicationDate = "2026-12-02";
      concurso.deadline = winterInstant(14, 12, 17, 0);
      concurso.plataforma = "AcinGov";

      world.ensureLote("Requalificação da Escola Básica de Marrazes", marrazes);
    })
    .and("que o Prumod tem o lote 1 desse concurso:")(({ world }: World, { table }) => {
      const lote = world.lote("Requalificação da Escola Básica de Marrazes", 1);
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
    .when("a Ana abre o concurso «Requalificação da Escola Básica de Marrazes»")(
      open("Requalificação da Escola Básica de Marrazes"),
    )
    .then("a consulta mostra o concurso:")((opened: Opened, { table }) => {
      // result verification
      const facts = factsOf(concursoOf(opened));

      for (const [label, value] of pairsOf(table)) expect(facts.get(label)).toBe(value);
    })
    .and("a linha do lote 1 do concurso «Requalificação da Escola Básica de Marrazes» mostra:")(
      (opened: Opened, { table }) => {
        // result verification
        const lote = loteOf(concursoOf(opened), 1);

        for (const [label, value] of pairsOf(table)) {
          // SAFETY: the scenario's table names only the lote fields that loteFieldOf has.
          const field = loteFieldOf[label as LoteField];

          expect(field(lote)).toBe(value);
        }
      },
    )
    .scenario(
      "A consulta lista os anúncios do concurso do mais antigo ao mais recente, cada um com a sua ligação, e marca o concurso como alterado",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and("que o Prumod tem o concurso «Requalificação do Moinho» com os anúncios:")(
      ({ world }: World, { table }) => {
        world.concurso("Requalificação do Moinho").anuncios = anunciosOf(table);
        world.ensureLote("Requalificação do Moinho", marrazes);
      },
    )
    .when("a Ana abre o concurso «Requalificação do Moinho»")(open("Requalificação do Moinho"))
    .then("a consulta lista os anúncios por esta ordem:")((opened: Opened, { table }) => {
      // result verification
      expect(
        concursoOf(opened).anuncios.map((anuncio) => [
          anuncio.tipo,
          anuncio.numero,
          anuncio.data,
          anuncio.motivo,
          anuncio.ligacao,
        ]),
      ).toEqual(
        table.map((row) => [
          row["tipo"],
          row["número"],
          row["data de publicação"],
          row["motivo"],
          row["ligação"],
        ]),
      );
    })
    .and("a consulta marca o concurso como «Alterado»")((opened: Opened) => {
      // state verification
      expect(concursoOf(opened).alterado).toBe(true);
    })
    .scenario("A consulta mostra o estado do concurso")
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(at10)
    .and(
      "que o Prumod tem o concurso «Obra de teste» com prazo de entrega <prazo de entrega> e intenção de cancelamento <intenção de cancelamento>",
    )(({ world }: World, { rawExample }: { rawExample: Record<string, string> }) => {
      const concurso = world.concurso("Obra de teste");

      concurso.deadline = deadlineOf(rawExample["prazo de entrega"]!);
      concurso.intencaoCancelamento = rawExample["intenção de cancelamento"] === "sim";

      world.ensureLote("Obra de teste", marrazes);
    })
    .when("a Ana abre o concurso «Obra de teste»")(open("Obra de teste"))
    .then("a consulta mostra o estado «<estado>»")(
      (opened: Opened, { rawExample }: { rawExample: Record<string, string> }) => {
        // result verification
        expect(factsOf(concursoOf(opened)).get("estado")).toBe(rawExample["estado"]);
      },
    )
    .scenario(
      "A consulta só lista os lotes dentro do raio, mesmo que o concurso tenha lotes fora dele",
    )
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre o concurso «Obra de teste»")(open("Obra de teste"))
    .then("a consulta lista os lotes:")((opened: Opened, { table }) => {
      // result verification
      expect(concursoOf(opened).lotes.map((lote) => [String(lote.numero), lote.distancia])).toEqual(
        table.map((row) => [row["lote"], row["distância"]]),
      );
    })
    .but("a consulta não lista o lote 2")((opened: Opened) => {
      // result verification
      expect(concursoOf(opened).lotes.map((lote) => lote.numero)).not.toContain(2);
    })
    .scenario("Um concurso sem lotes dentro do raio não abre, e a descoberta diz porquê")
    .given("que o Prumod tem o lote 1 do concurso «Obra distante» a 62 km da empresa")(
      ({ world }: World) => {
        world.addLote({
          concurso: "Obra distante",
          place: { kmFromCompany: kilometres("62 km") },
        });
      },
    )
    .when("a Ana abre o concurso «Obra distante»")(open("Obra distante"))
    .then(
      "a descoberta recusa abrir o concurso com a mensagem «O concurso está fora do raio de pesquisa de 50 km»",
    )((opened: Opened) => {
      // result verification
      if (opened.outcome.outcome !== "refused")
        throw new Error("The consulta opened the concurso.");

      expect(concursoRefusalText(opened.outcome)).toBe(
        "O concurso está fora do raio de pesquisa de 50 km",
      );
    })
    .and("a consulta não abre nenhum concurso")((opened: Opened) => {
      // state verification
      expect(opened.world.view.search.consultaId).toBeUndefined();
    })
    .run({ includeTags: ["@backend"] });
}

// Each adapter has its own store, so the scenarios run on both.
describe("Consult a concurso: in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});

describe("Consult a concurso: Drizzle LoteRepository on the disposable database", () => {
  bind(() => DatabaseLoteStore.create());
});
