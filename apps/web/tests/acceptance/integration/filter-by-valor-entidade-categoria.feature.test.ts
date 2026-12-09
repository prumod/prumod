import { randomUUID } from "node:crypto";
import { categorias, POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import { PlaceCatalogue } from "@prumod/shared/places";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { z } from "zod";
import { feature } from "../../../../../features/discovery/filter-by-valor-entidade-categoria.feature";
import { LoteTableViewModel } from "../../../src/pages/discovery/viewModels/loteTable.viewModel.js";
import { ActionCatalogue } from "../../../src/shared/actions/actions.js";
import type { ActionInputPayload, Step } from "../../../src/shared/actions/actions.js";
import { Alvara, Company } from "../../../src/shared/modules/company/company.js";
import {
  ChangeViewUseCase,
  GetComparisonUseCase,
  GetConcursoUseCase,
  DiscoveryView,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  categoriaFilterLabel,
  discoveryActions,
  discoverySearchSchema,
} from "../../../src/shared/modules/discovery/discovery.js";
import type {
  DiscoveryActionContext,
  LoteList,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore } from "../../support/discoveryWorld.js";
import { applyFilters } from "../../support/filters.js";
import { placeIdOf } from "../../support/places.js";
import { centsOf, kilometres } from "../../support/tables.js";

const places = PlaceCatalogue.caop2025();

// High-value unit tests: ListLotesUseCase, DiscoveryView, discoverySearchSchema and the
// searchLotes action through their entry points, with real filters, on both adapters of
// LoteRepository. The browser suite binds the scenarios that have no @backend tag.

type World = { world: DiscoveryWorld };

type Opened = World & { list: LoteList };

type Rows = readonly Readonly<Record<string, string>>[];

const marrazes = { distrito: "Leiria", concelho: "Leiria", freguesia: "Marrazes e Barosa" };

function categoriaIdOf(label: string) {
  if (label === "Por classificar") return null;

  const found = categorias.find(
    (categoria) => categoria.name === label || `${categoria.id}.ª ${categoria.name}` === label,
  );

  if (found === undefined) throw new Error("Unknown categoria: " + label);

  return found.id;
}

function filterCategoriaOf(label: string): CategoriaOfCpv {
  if (label === "Por classificar") return POR_CLASSIFICAR;

  const id = categoriaIdOf(label);

  if (id === null) throw new Error("Unknown categoria: " + label);

  return id;
}

function eurosOf(text: string): number {
  return Number(text.replace(/[^\d.-]/g, ""));
}

function addMarrazesLotes({ world }: World, { table }: { table: Rows }) {
  for (const row of table) {
    world.addLote({
      concurso: row["concurso"]!,
      numero: Number(row["lote"]),
      place: marrazes,
      valorCents:
        row["valor anunciado"] === undefined ? 22_000_000 : centsOf(row["valor anunciado"]),
      categoria:
        row["categoria do CPV"] === undefined ? "1" : categoriaIdOf(row["categoria do CPV"]),
    });
  }
}

function addMarrazesConcursos({ world }: World, { table }: { table: Rows }) {
  for (const row of table) {
    world.addLote({
      concurso: row["concurso"]!,
      numero: 1,
      place: marrazes,
      valorCents:
        row["valor anunciado"] === undefined ? 22_000_000 : centsOf(row["valor anunciado"]),
      categoria:
        row["categoria do CPV"] === undefined ? "1" : categoriaIdOf(row["categoria do CPV"]),
    });

    if (row["entidade adjudicante"] !== undefined)
      world.concurso(row["concurso"]!).entidade = row["entidade adjudicante"];
  }
}

function addPlacedConcursos({ world }: World, { table }: { table: Rows }) {
  for (const row of table) {
    world.addLote({
      concurso: row["concurso"]!,
      numero: 1,
      place: {
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      },
    });

    if (row["entidade adjudicante"] !== undefined)
      world.concurso(row["concurso"]!).entidade = row["entidade adjudicante"];
  }
}

function setAlvara({ world }: World, { table }: { table: Rows }) {
  world.setAlvara(
    Alvara.make(
      table.map((row) => ({
        subcategoria: row["subcategoria"]!,
        classe: Number(row["classe"]),
      })),
    ),
  );
}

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

function expectEntidadeOptions({ list }: Opened, { table }: { table: Rows }) {
  // result verification
  expect(
    list.entidadeOptions.map((option) => ({
      "entidade adjudicante": option.designacao,
      lotes: String(option.lotes),
    })),
  ).toEqual(table);
}

function expectCategoriaOptions({ list }: Opened, { table }: { table: Rows }) {
  // result verification
  expect(list.categoriaOptions.map((id) => ({ categoria: categoriaFilterLabel(id) }))).toEqual(
    table,
  );
}

const listingSummary = z.object({ concursos: z.array(z.object({ titulo: z.string() })) });

function titlesOfResult(result: ActionInputPayload) {
  return listingSummary.parse(result).concursos.map((concurso) => concurso.titulo);
}

function assistantInputFromRows(rows: Rows): ActionInputPayload {
  const input: Record<string, ActionInputPayload[string]> = {};
  const valor: Record<string, number> = {};

  for (const row of rows) {
    const key = row["filtro"]!;
    const raw = row["valor"]!;

    if (key === "distância") input["distanceKm"] = kilometres(raw);
    else if (key === "valor mínimo") valor["min"] = eurosOf(raw);
    else if (key === "valor máximo") valor["max"] = eurosOf(raw);
    else if (key === "entidade adjudicante")
      input["entidades"] = raw === "nenhuma" ? [] : raw.split(", ");
    else if (key === "categoria") input["categorias"] = raw === "nenhuma" ? [] : raw.split(", ");
    else throw new Error("Unknown assistant filter: " + key);
  }

  if (Object.keys(valor).length > 0) input["valor"] = valor;

  return input;
}

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

function urlValue(text: string): Json {
  try {
    return JSON.parse(text);
  } catch {
    return text;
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

  function requireStore() {
    if (store === undefined) throw new Error("The lote store was not created.");

    return store;
  }

  async function assistantSearch(world: DiscoveryWorld, rawInput: ActionInputPayload) {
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
      rawInput,
    );
  }

  const marrazesLotesHeader =
    "que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:";

  const marrazesConcursosHeader =
    "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:";

  feature
    .background()
    .given("que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km")(
      () => ({ world: new DiscoveryWorld(companyInLeiria(50), requireStore()) }),
    )
    .scenario("Filtrar por valor anunciado inclui o mínimo e o máximo, e cada limite é opcional")
    .given(marrazesLotesHeader)(addMarrazesLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos «<concursos>»")(expectTitles)
    .scenario("Um lote sem valor anunciado não é escondido pelo filtro de valor")
    .given(marrazesLotesHeader)(addMarrazesLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos:")(expectOrder)
    .and(
      "a linha do lote 1 do concurso «Obra sem preço base» mostra o valor «—», com ⚠ «Valor não indicado no anúncio»",
    )(({ list }: Opened) => {
      // result verification
      const group = LoteTableViewModel.fromDomain(list).groups.find(
        (each) => each.titulo === "Obra sem preço base",
      );

      const lote = group?.lotes.find((each) => each.numero === 1);

      expect(lote?.valor).toBe("—");
      expect(lote?.avisos).toContain("Valor não indicado no anúncio");
    })
    .but("a tabela não lista o concurso «Arranjo do Parque Infantil»")(({ list }: Opened) => {
      // result verification
      expect(titles(list)).not.toContain("Arranjo do Parque Infantil");
    })
    .scenario("Com o mínimo superior ao máximo, o filtro de valor não se aplica")
    .given(marrazesLotesHeader)(addMarrazesLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos:")(expectOrder)
    .and("o filtro de valor não está aplicado")(({ list }: Opened) => {
      // result verification
      expect(list.filters.valorApplied).toBe(false);
    })
    .scenario("Um valor anunciado inválido no endereço cai para sem limite")
    .when("a Ana abre a descoberta por um endereço com <campo> «<valor>»")(
      ({ world }: World, { rawExample }) => {
        const end = rawExample["campo"] === "valor mínimo" ? "min" : "max";

        world.view = DiscoveryView.make(
          discoverySearchSchema.parse({ valor: { [end]: urlValue(rawExample["valor"]!) } }),
        );
      },
    )
    .then("a descoberta fica sem <campo>")(({ world }: World, { rawExample }) => {
      const end = rawExample["campo"] === "valor mínimo" ? "min" : "max";

      // state verification
      expect(world.view.search.valor[end]).toBeUndefined();
    })
    .scenario(
      "Com o mínimo superior ao máximo no assistente, a pesquisa corre sem aplicar o filtro de valor e informa-o",
    )
    .given(marrazesLotesHeader)(addMarrazesLotes)
    .when("o assistente pesquisa os lotes com:")(async ({ world }: World, { table }) =>
      assistantSearch(world, assistantInputFromRows(table)),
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
    .and("o efeito do passo indica que o filtro de valor não foi aplicado")(
      ({ step }: { step: Step }) => {
        // result verification
        expect(step.effect).toContain("filtro de valor não aplicado");
      },
    )
    .scenario("O assistente recusa um valor anunciado negativo ou decimal como pedido inválido")
    .when("o assistente pesquisa os lotes com <campo> «<valor>»")(
      async ({ world }: World, { rawExample }) => {
        const end = rawExample["campo"] === "valor mínimo" ? "min" : "max";

        return assistantSearch(world, { valor: { [end]: Number(rawExample["valor"]!) } });
      },
    )
    .then("o pedido do assistente é recusado por «pedido inválido»")(({ step }: { step: Step }) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "invalidInput" });
    })
    .scenario(
      "Filtrar por uma ou mais entidades adjudicantes lista os seus lotes, e sem nenhuma entram todos",
    )
    .given(marrazesConcursosHeader)(addMarrazesConcursos)
    .when("a Ana filtra os lotes por:")(filter)
    .then("a tabela lista os concursos «<concursos>»")(expectTitles)
    .scenario(
      "As opções de entidade adjudicante mostram só as dos lotes que passam os outros filtros, com contagem e por ordem alfabética",
    )
    .given("que o Prumod tem os concursos:")(addPlacedConcursos)
    .when("a Ana filtra os lotes por:")(filter)
    .then("as opções de entidade adjudicante são, por esta ordem:")(expectEntidadeOptions)
    .but("as opções de entidade adjudicante não incluem «Município de Pombal»")(
      ({ list }: Opened) => {
        // result verification
        expect(list.entidadeOptions.map((option) => option.designacao)).not.toContain(
          "Município de Pombal",
        );
      },
    )
    .and("as opções de entidade adjudicante não incluem «Infraestruturas de Portugal»")(
      ({ list }: Opened) => {
        // result verification
        expect(list.entidadeOptions.map((option) => option.designacao)).not.toContain(
          "Infraestruturas de Portugal",
        );
      },
    )
    .scenario(
      "Escolher uma entidade adjudicante não esconde as outras opções de entidade adjudicante",
    )
    .given(marrazesConcursosHeader)(addMarrazesConcursos)
    .when("a Ana filtra os lotes por:")(filter)
    .then("as opções de entidade adjudicante são, por esta ordem:")(expectEntidadeOptions)
    .and("a tabela lista os concursos:")(expectOrder)
    .scenario(
      "Uma entidade adjudicante escolhida mantém-se na lista com 0 lotes quando outro filtro a esvazia",
    )
    .given("que o Prumod tem os concursos:")(addPlacedConcursos)
    .when("a Ana filtra os lotes por:")(filter)
    .then("as opções de entidade adjudicante são, por esta ordem:")(expectEntidadeOptions)
    .and("a tabela não lista nenhum lote")(({ list }: Opened) => {
      // result verification
      expect(list.count).toBe(0);
    })
    .scenario("Um identificador desconhecido de entidade adjudicante sai do filtro")
    .given(
      "que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», da entidade «Município de Leiria», com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(({ world }: World) => {
      world.addLote({
        concurso: "Requalificação da Escola Básica de Marrazes",
        numero: 1,
        place: marrazes,
      });
      world.concurso("Requalificação da Escola Básica de Marrazes").entidade =
        "Município de Leiria";
    })
    .when(
      "a Ana abre a descoberta com um identificador desconhecido no filtro de entidade adjudicante",
    )(async ({ world }: World) => {
      world.view = DiscoveryView.withFilters(
        world.view,
        { entidadeIds: [randomUUID()] },
        world.company.radius,
      );

      return { list: await world.list() };
    })
    .then("o filtro de entidade adjudicante fica vazio")(({ list }: Opened) => {
      // state verification
      expect(list.filters.entidadeIds).toEqual([]);
    })
    .and("a tabela lista os concursos:")(expectOrder)
    .scenario(
      "O filtro de categoria oferece as categorias do alvará e «Por classificar», e filtra por uma ou mais",
    )
    .given("que a empresa tem o alvará:")(setAlvara)
    .and(marrazesLotesHeader)(addMarrazesLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("as opções do filtro de categoria são:")(expectCategoriaOptions)
    .but("as opções do filtro de categoria não incluem «4.ª Instalações elétricas e mecânicas»")(
      ({ list }: Opened) => {
        // result verification
        expect(list.categoriaOptions.map(categoriaFilterLabel)).not.toContain(
          "4.ª Instalações elétricas e mecânicas",
        );
      },
    )
    .and("a tabela lista os concursos «<concursos>»")(expectTitles)
    .scenario("Com o alvará vazio, o filtro de categoria oferece apenas «Por classificar»")
    .given("que a empresa tem o alvará vazio")(({ world }: World) => {
      world.setAlvara(Alvara.empty());
    })
    .and(marrazesLotesHeader)(addMarrazesLotes)
    .when("a Ana filtra os lotes por:")(filter)
    .then("as opções do filtro de categoria são:")(expectCategoriaOptions)
    .and("a tabela lista os concursos:")(expectOrder)
    .scenario("Uma categoria no endereço fora do alvará da empresa sai do filtro")
    .given("que a empresa tem o alvará:")(setAlvara)
    .and(
      "que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», com o lote 1 em Leiria, Leiria, Marrazes e Barosa e categoria do CPV «Edifícios e património construído»",
    )(({ world }: World) => {
      world.addLote({
        concurso: "Requalificação da Escola Básica de Marrazes",
        numero: 1,
        place: marrazes,
        categoria: categoriaIdOf("Edifícios e património construído"),
      });
    })
    .when(
      "a Ana abre a descoberta com a categoria «4.ª Instalações elétricas e mecânicas» no endereço",
    )(async ({ world }: World) => {
      world.view = DiscoveryView.make(
        discoverySearchSchema.parse({
          categorias: [filterCategoriaOf("4.ª Instalações elétricas e mecânicas")],
        }),
      );

      return { list: await world.list() };
    })
    .then("o filtro de categoria fica vazio")(({ list }: Opened) => {
      // state verification
      expect(list.filters.categorias).toEqual([]);
    })
    .and("a tabela lista os concursos:")(expectOrder)
    .scenario(
      "Limpar os filtros retira o valor, as entidades adjudicantes e as categorias, mantendo a ordem",
    )
    .given("que a empresa tem o alvará:")(setAlvara)
    .and("que a Ana ordenou a descoberta por prazo de entrega")(({ world }: World) => {
      world.view = DiscoveryView.withSort(world.view, "deadline");
    })
    .and("que a Ana filtrou os lotes por:")(({ world }: World, { table }) => {
      applyFilterRows(world, table);
    })
    .when("a Ana limpa os filtros")(({ world }: World) => {
      world.view = DiscoveryView.clearFilters(world.view);
    })
    .then("a descoberta fica sem valor, sem entidades adjudicantes e sem categorias")(
      ({ world }: World) => {
        // state verification
        expect({
          valor: world.view.search.valor,
          entidadeIds: world.view.search.entidadeIds,
          categorias: world.view.search.categorias,
        }).toEqual({
          valor: {},
          entidadeIds: [],
          categorias: [],
        });
      },
    )
    .and("a descoberta continua ordenada por prazo de entrega")(({ world }: World) => {
      // state verification
      expect(world.view.search.sort).toBe("deadline");
    })
    .scenario(
      "O assistente pesquisa lotes por valor, entidade adjudicante e categoria, traduzindo os nomes pelas opções oferecidas",
    )
    .given("que a empresa tem o alvará:")(setAlvara)
    .and(marrazesConcursosHeader)(addMarrazesConcursos)
    .when("o assistente pesquisa os lotes com:")(async ({ world }: World, { table }) =>
      assistantSearch(world, assistantInputFromRows(table)),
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
    .scenario("O assistente recusa um nome de entidade adjudicante ambíguo e devolve os candidatos")
    .given(marrazesConcursosHeader)(addMarrazesConcursos)
    .when("o assistente pesquisa os lotes com a entidade adjudicante «Município»")(
      async ({ world }: World) => assistantSearch(world, { entidades: ["Município"] }),
    )
    .then(
      "o pedido do assistente é recusado por «pedido ambíguo», com as entidades «Município de Leiria» e «Município de Pombal»",
    )(({ step }: { step: Step }) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "ambiguous" });
      expect(step.effect).toContain("Município de Leiria");
      expect(step.effect).toContain("Município de Pombal");
    })
    .scenario(
      "O assistente recusa uma entidade adjudicante ou categoria fora das opções oferecidas",
    )
    .given("que a empresa tem o alvará:")(setAlvara)
    .and(
      "que o Prumod tem o concurso «Requalificação da Escola Básica de Marrazes», da entidade «Município de Leiria», com o lote 1 em Leiria, Leiria, Marrazes e Barosa",
    )(({ world }: World) => {
      world.addLote({
        concurso: "Requalificação da Escola Básica de Marrazes",
        numero: 1,
        place: marrazes,
      });
      world.concurso("Requalificação da Escola Básica de Marrazes").entidade =
        "Município de Leiria";
    })
    .when("o assistente pesquisa os lotes com <filtro> «<valor>»")(
      async ({ world }: World, { rawExample }) => {
        const field =
          rawExample["filtro"] === "a entidade adjudicante" ? "entidades" : "categorias";

        return assistantSearch(world, { [field]: [rawExample["valor"]!] });
      },
    )
    .then("o pedido do assistente é recusado por «pedido inválido»")(({ step }: { step: Step }) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "invalidInput" });
    })
    .scenario(
      "O assistente recusa uma entidade adjudicante excluída pelos outros filtros e devolve as opções oferecidas",
    )
    .given("que o Prumod tem os concursos:")(addPlacedConcursos)
    .when("o assistente pesquisa os lotes com:")(async ({ world }: World, { table }) =>
      assistantSearch(world, assistantInputFromRows(table)),
    )
    .then(
      "o pedido do assistente é recusado por «pedido inválido», com as entidades oferecidas «Município de Leiria»",
    )(({ step }: { step: Step }) => {
      // result verification
      expect(step).toMatchObject({ outcome: "refused", reason: "invalidInput" });
      expect(step.effect).toContain("Município de Leiria");
    })
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory LoteRepository, filtering by valor, entidade and categoria", () => {
  bind(async () => new MemoryLoteStore());
});

describe("The Drizzle LoteRepository, filtering by valor, entidade and categoria", () => {
  bind(() => DatabaseLoteStore.create());
});
