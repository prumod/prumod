import { categorias, categoriaOfCpv, POR_CLASSIFICAR } from "@prumod/shared/categorias";
import type { CategoriaId, CategoriaOfCpv } from "@prumod/shared/categorias";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { Bdd } from "vitest-cucumber-context-mapper/bdd";
import { feature } from "../../../../../features/discovery/set-a-lote-categoria.feature";
import type { Step } from "../../../src/shared/actions/actions.js";
import type { Company } from "../../../src/shared/modules/company/company.js";
import { categoriaFilterLabel } from "../../../src/shared/modules/discovery/discovery.js";
import type { CategoriaOrigin } from "../../../src/shared/modules/discovery/discovery.js";
import {
  DatabaseLoteStore,
  DiscoveryWorld,
  MemoryLoteStore,
  companyInLeiria,
} from "../../support/discoveryWorld.js";
import type { LoteStore } from "../../support/discoveryWorld.js";

// High-value unit tests: SetLoteCategoriaUseCase, ListLotesUseCase and the company's manual
// categoria through their entry points, with real filters and both adapter pairs: the in-memory
// LoteRepository and LoteCategoriaRepository, and the Drizzle ones on the disposable database read
// as cairn_web. The browser suite binds the scenarios that have no @backend tag.

// A name, a place or a label between «», a comma or the end of the text.
const Text = Bdd.parameter(/[^»,]+/, (value) => value);

const Number_ = Bdd.int();

type Scenario = { world: DiscoveryWorld; concurso: string };

/** «1.ª Edifícios e património construído» → «1»; «Por classificar» → «porClassificar». */
function categoriaOfLabel(label: string): CategoriaOfCpv {
  if (label === categoriaFilterLabel(POR_CLASSIFICAR)) return POR_CLASSIFICAR;

  const found = categorias.find((categoria) => categoriaFilterLabel(categoria.id) === label);

  if (found === undefined) throw new Error("Unknown categoria: " + label);

  return found.id;
}

function categoriaIdOfLabel(label: string): CategoriaId {
  const categoria = categoriaOfLabel(label);

  if (categoria === POR_CLASSIFICAR)
    throw new Error("«Por classificar» is not an annex I categoria.");

  return categoria;
}

/** The CPV categoria of a lote as the world seeds it: null is «Por classificar». */
function cpvOfLabel(label: string): CategoriaId | null {
  const categoria = categoriaOfLabel(label);

  return categoria === POR_CLASSIFICAR ? null : categoria;
}

/** «manual» and «CPV», as the scenarios and the page write the origin. */
function originOfLabel(label: string): CategoriaOrigin {
  if (label === "manual") return "manual";

  if (label === "CPV") return "cpv";

  throw new Error("Unknown origin: " + label);
}

function marrazes(distrito: string, concelho: string, freguesia: string) {
  return { distrito, concelho, freguesia: freguesia.trim() };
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

  function addConcurso(
    { world }: { world: DiscoveryWorld },
    titulo: string,
    numero: number,
    distrito: string,
    concelho: string,
    freguesia: string,
  ) {
    world.addLote({
      concurso: titulo,
      numero,
      place: marrazes(distrito, concelho, freguesia),
      categoria: null,
    });

    return { concurso: titulo };
  }

  function setCpvCategoria({ world, concurso }: Scenario, numero: number, label: string) {
    world.lote(concurso, numero).categoria = cpvOfLabel(label);
  }

  async function define(
    { world, concurso }: Scenario,
    numero: number,
    titulo: string,
    label: string,
  ) {
    expect(titulo).toBe(concurso);

    return { step: await world.setLoteCategoria(titulo, numero, categoriaIdOfLabel(label)) };
  }

  async function reset({ world, concurso }: Scenario, numero: number, titulo: string) {
    expect(titulo).toBe(concurso);

    return { step: await world.setLoteCategoria(titulo, numero, null) };
  }

  async function expectShows(
    world: DiscoveryWorld,
    concurso: string,
    numero: number,
    label: string,
    origin: string,
    company?: Company,
  ) {
    const lote = await world.listedLote(concurso, numero, company);

    // result verification
    expect(lote).toMatchObject({
      categoria: categoriaOfLabel(label),
      categoriaOrigem: originOfLabel(origin),
    });
  }

  // A stored builder: `oxfmt` and the tagged-chain lint rule lay out a tagged chain differently, and the
  // rule skips chains that start from a stored builder.
  const background = feature.background();

  background.given`que a empresa «${Text}» fica em Leiria e tem o raio de pesquisa de ${Number_} km`(
    (_, name, radiusKm) => ({
      world: new DiscoveryWorld(companyInLeiria(radiusKm, name), requireStore()),
    }),
  ).scenario("Definir uma categoria à mão faz a empresa ver essa categoria, marcada como manual")
    .given`que são ${Number_}:${Number_} de ${Number_}/${Number_}/${Number_}, hora de Lisboa`(
    ({ world }, hour, minute, day, month, year) => {
      // Lisbon keeps UTC+0 in winter, as in December.
      world.now = new Date(Date.UTC(year, month - 1, day, hour, minute));
    },
  ).and`que o Prumod tem o concurso «${Text}» com o lote ${Number_} em ${Text}, ${Text}, ${Text}`(
    (scenario, titulo, numero, distrito, concelho, freguesia) =>
      addConcurso(scenario, titulo, numero, distrito, concelho, freguesia),
  ).and`que o lote ${Number_} tem o CPV ${Text}, cuja categoria do CPV é «${Text}»`(
    (scenario, numero, cpv, label) => {
      // The example's own claim: the CPV table gives this CPV the stated categoria.
      expect(categoriaOfCpv(cpv)).toBe(categoriaOfLabel(label));
      setCpvCategoria(scenario, numero, label);
    },
  ).when`a Ana define a categoria do lote ${Number_} de «${Text}» como «${Text}»`(define)
    .then`o lote ${Number_} de «${Text}» mostra a categoria «${Text}» com origem «${Text}»`(
    async ({ world }, numero, titulo, label, origin) => {
      await expectShows(world, titulo, numero, label, origin);
    },
  ).scenario("Definir a mesma categoria que o CPV continua a contar como escolha manual")
    .given`que o Prumod tem o concurso «${Text}» com o lote ${Number_} em ${Text}, ${Text}, ${Text}`(
    (scenario, titulo, numero, distrito, concelho, freguesia) =>
      addConcurso(scenario, titulo, numero, distrito, concelho, freguesia),
  ).and`que a categoria do CPV do lote ${Number_} é «${Text}»`(setCpvCategoria)
    .when`a Ana define a categoria do lote ${Number_} de «${Text}» como «${Text}»`(define)
    .then`o lote ${Number_} de «${Text}» mostra a categoria «${Text}» com origem «${Text}»`(
    async ({ world }, numero, titulo, label, origin) => {
      await expectShows(world, titulo, numero, label, origin);
    },
  ).scenario("Repor a categoria do CPV retira a escolha manual e não volta à escolha anterior")
    .given`que o Prumod tem o concurso «${Text}» com o lote ${Number_} em ${Text}, ${Text}, ${Text}`(
    (scenario, titulo, numero, distrito, concelho, freguesia) =>
      addConcurso(scenario, titulo, numero, distrito, concelho, freguesia),
  ).and`que a categoria do CPV do lote ${Number_} é «${Text}»`(setCpvCategoria)
    .and`que a Ana definiu a categoria do lote ${Number_} como «${Text}» e depois como «${Text}»`(
    async ({ world, concurso }, numero, first, second) => {
      await world.setLoteCategoria(concurso, numero, categoriaIdOfLabel(first));
      await world.setLoteCategoria(concurso, numero, categoriaIdOfLabel(second));
    },
  ).when`a Ana repõe a categoria do CPV do lote ${Number_} de «${Text}»`(reset)
    .then`o lote ${Number_} de «${Text}» mostra a categoria «${Text}» com origem «${Text}»`(
    async ({ world }, numero, titulo, label, origin) => {
      await expectShows(world, titulo, numero, label, origin);
    },
  ).scenario("Uma nova tabela do CPV recalcula a categoria do CPV, mas não muda a categoria manual")
    .given`que o Prumod tem o concurso «${Text}» com o lote ${Number_} em ${Text}, ${Text}, ${Text}`(
    (scenario, titulo, numero, distrito, concelho, freguesia) =>
      addConcurso(scenario, titulo, numero, distrito, concelho, freguesia),
  ).and`que a categoria do CPV do lote ${Number_} é «${Text}»`(setCpvCategoria)
    .and`que a Ana definiu a categoria do lote ${Number_} como «${Text}»`(
    async ({ world, concurso }, numero, label) => {
      await world.setLoteCategoria(concurso, numero, categoriaIdOfLabel(label));
    },
  ).and`que a tabela do CPV passa a dar «${Text}» ao CPV do lote ${Number_}`(
    (_, label, numero) => ({ recomputed: { numero, categoria: cpvOfLabel(label) } }),
  ).when("a recolha seguinte recalcula as categorias do CPV")(
    async ({ world, concurso, recomputed }) => {
      await world.recomputeCategoriaCpv(concurso, recomputed.numero, recomputed.categoria);
    },
  ).then`o lote ${Number_} de «${Text}» mostra a categoria «${Text}» com origem «${Text}»`(
    async ({ world }, numero, titulo, label, origin) => {
      await expectShows(world, titulo, numero, label, origin);
    },
  ).when`a Ana repõe a categoria do CPV do lote ${Number_} de «${Text}»`(reset)
    .then`o lote ${Number_} de «${Text}» mostra a categoria «${Text}» com origem «${Text}»`(
    async ({ world }, numero, titulo, label, origin) => {
      await expectShows(world, titulo, numero, label, origin);
    },
  ).scenario("A categoria escolhida por uma empresa não muda a lista de outra empresa")
    .given`que o Prumod tem o concurso «${Text}» com o lote ${Number_} em ${Text}, ${Text}, ${Text}`(
    (scenario, titulo, numero, distrito, concelho, freguesia) =>
      addConcurso(scenario, titulo, numero, distrito, concelho, freguesia),
  ).and`que a categoria do CPV do lote ${Number_} é «${Text}»`(setCpvCategoria)
    .and`que a empresa «${Text}» fica em Leiria, tem o raio de pesquisa de ${Number_} km e também tem o lote ${Number_} na sua lista`(
    (_, name, radiusKm) => ({ other: companyInLeiria(radiusKm, name) }),
  ).when`a Ana define a categoria do lote ${Number_} de «${Text}» como «${Text}»`(define)
    .then`a lista de «${Text}» mostra o lote ${Number_} com a categoria «${Text}» e origem «${Text}»`(
    async ({ world, concurso, other }, name, numero, label, origin) => {
      expect(name).toBe(other.name);
      await expectShows(world, concurso, numero, label, origin, other);
    },
  ).scenario(
    "Definir a categoria de um lote fora do raio é recusado antes de ler a categoria antiga",
  ).given`que o Prumod tem o concurso «${Text}» com o lote ${Number_} em ${Text}, ${Text}, ${Text}`(
    (scenario, titulo, numero, distrito, concelho, freguesia) =>
      addConcurso(scenario, titulo, numero, distrito, concelho, freguesia),
  ).and`que a empresa tem o raio de pesquisa de ${Number_} km`(({ world }, radiusKm) => {
    world.company = companyInLeiria(radiusKm, world.company.name);
  }).when`a Ana define a categoria do lote ${Number_} de «${Text}» como «${Text}»`(define)
    .then`a alteração é recusada com o motivo «${Text}»`(({ step }, reason) => {
    // result verification
    expect(step).toMatchObject({ outcome: "refused", reason });
  }).and`a categoria do lote ${Number_} de «${Text}» não muda`(
    async ({ world }, numero, titulo) => {
      // state verification
      expect(await world.chosenCategoria(titulo, numero)).toBeNull();
    },
  ).scenario("A alteração de categoria guarda a categoria anterior, a nova e a origem de cada uma")
    .given`que o Prumod tem o concurso «${Text}» com o lote ${Number_} em ${Text}, ${Text}, ${Text}`(
    (scenario, titulo, numero, distrito, concelho, freguesia) =>
      addConcurso(scenario, titulo, numero, distrito, concelho, freguesia),
  ).and`que a categoria do CPV do lote ${Number_} é «${Text}»`(setCpvCategoria)
    .when`a Ana define a categoria do lote ${Number_} de «${Text}» como «${Text}»`(define)
    .then`a alteração guarda a categoria «${Text}», com origem «${Text}», como anterior e «${Text}», com origem «${Text}», como nova`(
    async (
      { world, concurso, step }: Scenario & { step: Step },
      before,
      beforeOrigin,
      after,
      afterOrigin,
    ) => {
      // result verification
      expect(step.dataChanges).toEqual([
        expect.objectContaining({
          entity: "lote",
          entityId: world.loteIdOf(concurso, 1),
          field: "categoria",
          oldValue: { categoria: categoriaOfLabel(before), origem: originOfLabel(beforeOrigin) },
          newValue: { categoria: categoriaOfLabel(after), origem: originOfLabel(afterOrigin) },
        }),
      ]);
    },
  ).run({ includeTags: ["@backend"] });
}

describe("The in-memory LoteRepository and LoteCategoriaRepository, setting a lote's categoria", () => {
  bind(async () => new MemoryLoteStore());
});

describe("The Drizzle LoteRepository and LoteCategoriaRepository, setting a lote's categoria", () => {
  bind(() => DatabaseLoteStore.create());
});
