import { categorias } from "@prumod/shared/categorias";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { feature } from "../../../../../features/discovery/lotes-within-the-radius.feature";
import { LoteTableViewModel } from "../../../src/pages/discovery/viewModels/loteTable.viewModel.js";
import type { LoteList } from "../../../src/shared/modules/discovery/discovery.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
  winterInstant,
} from "../../support/discoveryWorld.js";
import type { LoteStore } from "../../support/discoveryWorld.js";
import { applyFilters } from "../../support/filters.js";
import { centsOf, fields, isoDate, kilometres } from "../../support/tables.js";

// High-value unit tests: ListLotesUseCase through its entry point with a real RadiusFilter and
// PlaceCatalogue. Every scenario runs on both adapters of LoteRepository: the in-memory one, and
// the Drizzle one on the disposable database, read as cairn_web (so its grants are exercised).
// tests/system/ binds the @system scenario; the browser suite binds the others.

type World = { world: DiscoveryWorld };

type Opened = World & { list: LoteList };

const marrazes = { distrito: "Leiria", concelho: "Leiria", freguesia: "Marrazes e Barosa" };

function addLotes(world: DiscoveryWorld, table: readonly Readonly<Record<string, string>>[]) {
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

    const valor = row["valor anunciado"];

    if (valor !== undefined)
      world.lote(row["concurso"]!, Number(row["lote"])).valorCents = centsOf(valor);
  }
}

function inMarrazes({ world }: World) {
  world.addLote({ concurso: "Obra de teste", place: marrazes });
}

async function open({ world }: World) {
  return { list: await world.list() };
}

function listedRows(list: LoteList) {
  return LoteTableViewModel.fromDomain(list).groups.flatMap((group) =>
    group.lotes.map((lote) => ({ group, lote })),
  );
}

function rowOf({ list }: Opened, concurso: string, numero: number) {
  const found = listedRows(list).find(
    ({ group, lote }) => group.titulo === concurso && lote.numero === numero,
  );

  expect(found, `the table lists the lote ${numero} of «${concurso}»`).toBeDefined();

  return found!;
}

function deadlineOf(text: string) {
  if (text === "não indicado") return null;

  const [date, time] = text.split(" ");
  const [day, month] = (date ?? "").split("/").map(Number);
  const [hour, minute] = (time ?? "").split(":").map(Number);

  return winterInstant(day!, month!, hour!, minute!);
}

function setConcurso(world: DiscoveryWorld, deadline: string, intention: string) {
  const concurso = world.concurso("Obra de teste");

  concurso.deadline = deadlineOf(deadline);
  concurso.intencaoCancelamento = intention === "a intenção de cancelamento";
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
    .scenario("A tabela lista os lotes dentro do raio, cada um com a sua distância")
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then("a tabela lista os lotes:")(({ list }: Opened, { table }) => {
      // result verification
      const listed = listedRows(list).map(({ group, lote }) => ({
        concurso: group.titulo,
        lote: String(lote.numero),
        distância: lote.distancia,
      }));

      const key = (row: { concurso: string; lote: string }) => row.concurso + "|" + row.lote;

      expect(listed.toSorted((a, b) => key(a).localeCompare(key(b)))).toEqual(
        table
          .map((row) => ({
            concurso: row["concurso"]!,
            lote: row["lote"]!,
            distância: row["distância"]!,
          }))
          .toSorted((a, b) => key(a).localeCompare(key(b))),
      );
    })
    .scenario(
      "Um lote fora do raio não aparece, nem um de todo o distrito de um distrito fora do raio",
    )
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then("a tabela lista os lotes:")(({ list }: Opened, { table }) => {
      // result verification
      expect(
        listedRows(list).map(({ group, lote }) => [
          group.titulo,
          String(lote.numero),
          lote.distancia,
        ]),
      ).toEqual(table.map((row) => [row["concurso"], row["lote"], row["distância"]]));
    })
    .scenario("Um lote cuja distância arredondada não passa do raio aparece com essa distância")
    .given("que o Prumod tem o lote 1 do concurso «Obra de teste» a <distância> da empresa")(
      ({ world }: World, { rawExample }) => {
        world.addLote({
          concurso: "Obra de teste",
          place: { kmFromCompany: kilometres(rawExample["distância"]!) },
        });
      },
    )
    .when("a Ana abre a descoberta")(open)
    .then("a tabela lista os lotes:")(({ list }: Opened, { table }) => {
      // result verification
      expect(
        listedRows(list).map(({ group, lote }) => [
          group.titulo,
          String(lote.numero),
          lote.distancia,
        ]),
      ).toEqual(table.map((row) => [row["concurso"], row["lote"], row["distância"]]));
    })
    .scenario("Um lote cuja distância arredondada passa do raio não aparece")
    .given("que o Prumod tem o lote 1 do concurso «Obra de teste» a <distância> da empresa")(
      ({ world }: World, { rawExample }) => {
        world.addLote({
          concurso: "Obra de teste",
          place: { kmFromCompany: kilometres(rawExample["distância"]!) },
        });
      },
    )
    .when("a Ana abre a descoberta")(open)
    .then("a tabela não lista nenhum lote")(({ list }: Opened) => {
      // result verification
      expect(list.count).toBe(0);
    })
    .scenario(
      "Um lote numa freguesia que a CAOP não tem mostra a distância ao concelho, aproximada",
    )
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then("a tabela lista os lotes:")(({ list }: Opened, { table }) => {
      // result verification
      expect(
        listedRows(list).map(({ group, lote }) => [
          group.titulo,
          String(lote.numero),
          lote.distancia,
        ]),
      ).toEqual(table.map((row) => [row["concurso"], row["lote"], row["distância"]]));
    })
    .scenario(
      "Um lote de todo o distrito aparece, sem distância, quando algum ponto do distrito está dentro do raio",
    )
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then(
      "a tabela lista o lote 1 do concurso «Reabilitação de caminhos agrícolas» em «Todo o distrito», sem distância e sem ⚠",
    )((opened: Opened) => {
      // result verification
      const { lote } = rowOf(opened, "Reabilitação de caminhos agrícolas", 1);

      expect([lote.distrito, lote.concelho]).toEqual(["Coimbra", "Todo o distrito"]);
      expect(lote.distancia).toBe("—");
      expect(lote.avisos).toEqual([]);
    })
    .scenario("Um lote de todo o país aparece sempre, sem distância")
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then(
      "a tabela lista o lote 1 do concurso «Manutenção de edifícios do Estado» em «Todo o país», sem distância e sem ⚠",
    )((opened: Opened) => {
      // result verification
      const { lote } = rowOf(opened, "Manutenção de edifícios do Estado", 1);

      expect(lote.distrito).toBe("Todo o país");
      expect(lote.distancia).toBe("—");
      expect(lote.avisos).toEqual([]);
    })
    .scenario(
      "Um lote sem localização conhecida aparece, qualquer que seja o raio, marcado com ⚠ e o motivo",
    )
    .given("que o Prumod tem o lote 1 do concurso «Obra de teste» com o local «<local>»")(
      ({ world }: World, { rawExample }) => {
        world.addLote({
          concurso: "Obra de teste",
          place: {
            unplaced:
              rawExample["local"] === "Vários locais" ? "variosLocais" : "localizacaoDesconhecida",
          },
        });
      },
    )
    .when("a Ana abre a descoberta")(open)
    .then("a tabela lista o lote 1 do concurso «Obra de teste» sem distância e com ⚠ «<local>»")(
      (opened: Opened, { rawExample }) => {
        // result verification
        const { lote } = rowOf(opened, "Obra de teste", 1);

        expect(lote.distancia).toBe("—");
        expect(lote.avisos).toEqual([rawExample["local"]]);
      },
    )
    .scenario("Um lote sem preço base mostra «—», marcado com ⚠ e o motivo")
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then(
      "a linha do lote 1 do concurso «Obra de teste» mostra o valor «—», com ⚠ «Valor não indicado no anúncio»",
    )((opened: Opened) => {
      // result verification
      const { lote } = rowOf(opened, "Obra de teste", 1);

      expect(lote.valor).toBe("—");
      expect(lote.avisos).toEqual(["Valor não indicado no anúncio"]);
    })
    .scenario(
      "Um lote de um concurso cujo anúncio alterou os lotes aparece marcado com ⚠ e o motivo",
    )
    .given(
      "que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa",
    )(inMarrazes)
    .and("que um anúncio do concurso «Obra de teste» alterou o número de lotes")(
      ({ world }: World) => {
        world.concurso("Obra de teste").lotesAlterados = true;
      },
    )
    .when("a Ana abre a descoberta")(open)
    .then("a linha do lote 1 do concurso «Obra de teste» mostra o ⚠ «Lotes alterados no anúncio»")(
      (opened: Opened) => {
        // result verification
        expect(rowOf(opened, "Obra de teste", 1).lote.avisos).toEqual([
          "Lotes alterados no anúncio",
        ]);
      },
    )
    .scenario("Cada lote mostra a obra, a categoria, o valor anunciado e o local")
    .given("que o Prumod tem o lote:")(({ world }: World, { table }) => {
      const given = fields(table);

      world.addLote({
        concurso: given.get("concurso"),
        numero: Number(given.get("lote")),
        obra: given.get("obra"),
        categoria:
          categorias.find((categoria) => categoria.name === given.get("categoria do CPV"))?.id ??
          null,
        valorCents: centsOf(given.get("valor anunciado")),
        place: {
          distrito: given.get("distrito"),
          concelho: given.get("concelho"),
          freguesia: given.get("freguesia"),
        },
      });
    })
    .when("a Ana abre a descoberta")(open)
    .then("a linha do lote 1 do concurso «Requalificação da Escola Básica de Marrazes» mostra:")(
      (opened: Opened, { table }) => {
        // result verification
        const expected = fields(table);
        const { lote } = rowOf(opened, "Requalificação da Escola Básica de Marrazes", 1);

        expect({
          obra: lote.obra,
          categoria: lote.categoria.nome,
          "valor anunciado": lote.valor,
          distrito: lote.distrito,
          concelho: lote.concelho,
          freguesia: lote.freguesia,
        }).toEqual({
          obra: expected.get("obra"),
          categoria: expected.get("categoria"),
          "valor anunciado": expected.get("valor anunciado"),
          distrito: expected.get("distrito"),
          concelho: expected.get("concelho"),
          freguesia: expected.get("freguesia"),
        });
      },
    )
    .scenario("Um lote sem categoria mostra «Por classificar»")
    .given(
      "que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa",
    )(inMarrazes)
    .and("que o lote 1 do concurso «Obra de teste» não tem categoria")(({ world }: World) => {
      world.lote("Obra de teste", 1).categoria = null;
    })
    .when("a Ana abre a descoberta")(open)
    .then("a linha do lote 1 do concurso «Obra de teste» mostra a categoria «Por classificar»")(
      (opened: Opened) => {
        // result verification
        expect(rowOf(opened, "Obra de teste", 1).lote.categoria.nome).toBe("Por classificar");
      },
    )
    .scenario(
      "Os lotes de um concurso aparecem juntos, sob o concurso, pela ordem do número do lote",
    )
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then("o concurso «Requalificação do Moinho» aparece com os lotes 1 e 2, por esta ordem")(
      ({ list }: Opened) => {
        // result verification
        const group = LoteTableViewModel.fromDomain(list).groups.find(
          (each) => each.titulo === "Requalificação do Moinho",
        );

        expect(group?.lotes.map((lote) => lote.numero)).toEqual([1, 2]);
      },
    )
    .and("o concurso «Mercado Municipal de Pombal» aparece com o lote 1")(({ list }: Opened) => {
      const group = LoteTableViewModel.fromDomain(list).groups.find(
        (each) => each.titulo === "Mercado Municipal de Pombal",
      );

      expect(group?.lotes.map((lote) => lote.numero)).toEqual([1]);
    })
    .scenario("Os concursos aparecem pela data de publicação, o mais recente primeiro")
    .given(
      "que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:",
    )(({ world }: World, { table }) => {
      for (const row of table) {
        world.addLote({ concurso: row["concurso"]!, place: marrazes });
        world.concurso(row["concurso"]!).publicationDate = isoDate(row["data de publicação"]!);
      }
    })
    .when("a Ana abre a descoberta")(open)
    .then("a tabela lista os concursos por esta ordem:")(({ list }: Opened, { table }) => {
      // result verification
      expect(LoteTableViewModel.fromDomain(list).groups.map((group) => group.titulo)).toEqual(
        table.map((row) => row["concurso"]),
      );
    })
    .scenario(
      "O concurso mostra o estado, que o prazo de entrega e a intenção de cancelamento decidem",
    )
    .given("que são 10:00 de 02/12/2026, hora de Lisboa")(({ world }: World) => {
      world.now = winterInstant(2, 12, 10, 0);
    })
    .and(
      "que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa",
    )(inMarrazes)
    .and("que o concurso «Obra de teste» tem o prazo de entrega <prazo de entrega> e <intenção>")(
      ({ world }: World, { rawExample }) => {
        setConcurso(world, rawExample["prazo de entrega"]!, rawExample["intenção"]!);
      },
    )
    .when("a Ana filtra os lotes por:")(async ({ world }: World, { table }) => {
      applyFilters(world, table);

      return { list: await world.list() };
    })
    .then("o concurso «Obra de teste» aparece com o estado «<estado>»")(
      ({ list }: Opened, { rawExample }) => {
        // result verification
        expect(
          LoteTableViewModel.fromDomain(list).groups.find(
            (group) => group.titulo === "Obra de teste",
          )?.estado,
        ).toBe(rawExample["estado"]);
      },
    )
    .scenario(
      "O concurso mostra o prazo de entrega, ou remete para a plataforma quando o anúncio não o indica",
    )
    .given(
      "que o Prumod tem o lote 1 do concurso «Obra de teste» em Leiria, Leiria, Marrazes e Barosa",
    )(inMarrazes)
    .and(
      "que o concurso «Obra de teste» tem o prazo de entrega <prazo de entrega> e sem intenção de cancelamento",
    )(({ world }: World, { rawExample }) => {
      setConcurso(world, rawExample["prazo de entrega"]!, "sem intenção de cancelamento");
    })
    .when("a Ana abre a descoberta")(open)
    .then("o concurso «Obra de teste» mostra «<prazo mostrado>»")(
      ({ list }: Opened, { rawExample }) => {
        // result verification
        expect(
          LoteTableViewModel.fromDomain(list).groups.find(
            (group) => group.titulo === "Obra de teste",
          )?.prazo,
        ).toBe(rawExample["prazo mostrado"]);
      },
    )
    .scenario("A contagem diz quantos lotes estão listados")
    .given("que o Prumod tem os lotes:")(({ world }: World, { table }) => {
      addLotes(world, table);
    })
    .when("a Ana abre a descoberta")(open)
    .then("a descoberta mostra a contagem «3 lotes»")(({ list }: Opened) => {
      // result verification
      expect(LoteTableViewModel.fromDomain(list).count).toBe("3 lotes");
    })
    // The controlled Diário da República and the collector need a real database: tests/system/.
    .scenario("Os anúncios recolhidos do Diário da República aparecem na tabela dentro do raio")
    .skip()
    .run({ includeTags: ["@backend"] });
}

describe("The in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});

describe("The Drizzle LoteRepository", () => {
  bind(() => DatabaseLoteStore.create());
});
