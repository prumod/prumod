import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import {
  narrowed,
  randomSearch,
  randomWorld,
  seeded,
  type ListingWorld,
} from "../../../../../../tests/support/randomListing.js";
import type { PublicLoteReadModel } from "../../domain/candidateLote.readModel.js";
import type { DiscoverySearch } from "../../domain/discoverySearch.js";
import { estadoOf } from "../../domain/estado.js";
import type { LoteList, PlaceNode } from "../../domain/loteList.js";
import { InMemoryLoteRepositorySpy } from "../../repos/lote/InMemoryLoteRepositorySpy.js";
import type { LoteRepository, Narrowing } from "../../repos/lote/lote.repository.js";
import { InMemoryLoteCategoriaRepositorySpy } from "../../repos/loteCategoria/InMemoryLoteCategoriaRepositorySpy.js";
import { InMemoryRecolhaRepositorySpy } from "../../repos/recolha/InMemoryRecolhaRepositorySpy.js";
import { ListLotesUseCase } from "./listLotes.useCase.js";

// Typical test (helper, docs/research/formal-discovery-listing.md): the laws of the listing's
// observable contract, checked on seeded random worlds that satisfy the collector's invariants.
// LISTING_CASES raises the number of worlds; LISTING_SEED reruns one failing world.

const places = PlaceCatalogue.caop2025();
const cases = Number(process.env.LISTING_CASES ?? 150);
const firstSeed = Number(process.env.LISTING_SEED ?? 1);

const seeds = Array.from(
  { length: process.env.LISTING_SEED ? 1 : cases },
  (_, index) => firstSeed + index,
);

const setBy = { kind: "person", userId: "ana-user" } as const;

/** The world's categorias held the way the in-memory LoteRepository reads them. */
async function categoriasOf(world: ListingWorld) {
  const categorias = new InMemoryLoteCategoriaRepositorySpy();

  for (const [loteId, categoria] of world.manual)
    await categorias.set({ companyId: world.context.company.id, loteId, categoria, setBy });

  return categorias;
}

/**
 * A LoteRepository whose candidates are `candidates` and whose entidades are those of `all`, as
 * the Drizzle adapter reads entidades from their own table, whatever the narrowing dropped.
 */
function repositoryOf(
  candidates: InMemoryLoteRepositorySpy,
  all: InMemoryLoteRepositorySpy,
): LoteRepository {
  return {
    findCandidates: (companyId, narrowing) => candidates.findCandidates(companyId, narrowing),
    findEntidades: (ids) => all.findEntidades(ids),
    findLotes: (companyId, ids) => all.findLotes(companyId, ids),
    findByTitleWords: (words, nearest) => all.findByTitleWords(words, nearest),
    findConcurso: (companyId, id) => all.findConcurso(companyId, id),
    findConcursoSummaries: (ids) => all.findConcursoSummaries(ids),
    findLote: (id) => all.findLote(id),
  };
}

async function listing(
  world: ListingWorld,
  search: DiscoverySearch,
  lotes: readonly PublicLoteReadModel[] = world.lotes,
) {
  const categorias = await categoriasOf(world);
  const all = new InMemoryLoteRepositorySpy(world.lotes, [], categorias);
  const candidates = new InMemoryLoteRepositorySpy(lotes, [], categorias);

  const list = (
    await new ListLotesUseCase({
      lotes: repositoryOf(candidates, all),
      recolhas: new InMemoryRecolhaRepositorySpy([]),
      places,
    }).execute(world.context, search)
  ).getOrThrow();

  // SAFETY: execute calls findCandidates exactly once, before it reads anything else.
  const [[, narrowing]] = candidates.callsTo("findCandidates") as [[string, Narrowing]];

  return { list, narrowing };
}

const listedIds = (list: LoteList) =>
  new Set(list.groups.flatMap((group) => group.lotes.map((lote) => lote.id)));

const isSubset = (small: ReadonlySet<string>, big: ReadonlySet<string>) =>
  [...small].every((id) => big.has(id));

const treeTotal = (root: PlaceNode) =>
  root.lotes + root.children.reduce((sum, child) => sum + child.lotes, 0);

function shuffled<T>(items: readonly T[], seed: number) {
  const random = seeded(seed);

  return items
    .map((item) => ({ item, key: random() }))
    .toSorted((one, other) => one.key - other.key)
    .map(({ item }) => item);
}

/** Each seed: one world and three searches over it. */
const runs = seeds.flatMap((seed) => [0, 1, 2].map((searchSeed) => ({ seed, searchSeed })));

describe("ListLotesUseCase laws on seeded random worlds", () => {
  it("H1 refinement: the SQL narrowing never changes the listing", async () => {
    for (const { seed, searchSeed } of runs) {
      const world = randomWorld(seed);
      const search = randomSearch(world, searchSeed);
      const full = await listing(world, search);
      const kept = narrowed(world.lotes, full.narrowing);

      // result verification
      expect((await listing(world, search, kept)).list, `seed ${seed}/${searchSeed}`).toEqual(
        full.list,
      );
    }
  });

  it("H2 representation independence: the order of the candidates never shows", async () => {
    for (const { seed, searchSeed } of runs) {
      const world = randomWorld(seed);
      const search = randomSearch(world, searchSeed);
      const { list } = await listing(world, search);

      // result verification
      expect(
        (await listing(world, search, shuffled(world.lotes, seed + searchSeed))).list,
        `seed ${seed}/${searchSeed}`,
      ).toEqual(list);
    }
  });

  it("H3 conservation: the counts of the groups, the entidade options and the place tree agree", async () => {
    for (const { seed, searchSeed } of runs) {
      const world = randomWorld(seed);
      const search = randomSearch(world, searchSeed);
      const { list } = await listing(world, search);
      const label = `seed ${seed}/${searchSeed}`;
      const lotes = list.groups.flatMap((group) => group.lotes);

      // result verification
      expect(list.count, label).toBe(lotes.length);

      const applied = new Set(list.filters.entidadeIds);

      const offered = list.entidadeOptions
        .filter((option) => applied.size === 0 || applied.has(option.id))
        .reduce((sum, option) => sum + option.lotes, 0);

      expect(offered, label).toBe(list.count);

      if (list.filters.placeIds.length === 0) {
        const unplaced = lotes.filter(
          (lote) =>
            lote.warnings.includes("variosLocais") ||
            lote.warnings.includes("localizacaoDesconhecida"),
        ).length;

        expect(treeTotal(list.placeTree) + unplaced, label).toBe(list.count);
      }
    }
  });

  it("H4 order and estado: groups follow the sort, lotes their numero, estados the filter", async () => {
    for (const { seed, searchSeed } of runs) {
      const world = randomWorld(seed);
      const search = randomSearch(world, searchSeed);
      const { list } = await listing(world, search);
      const label = `seed ${seed}/${searchSeed}`;

      for (const group of list.groups) {
        const numeros = group.lotes.map((lote) => lote.numero);

        // result verification
        expect(numeros, label).toEqual(numeros.toSorted((one, other) => one - other));
        expect(new Set(numeros).size, label).toBe(numeros.length);

        const deadline = group.deadline === null ? null : new Date(group.deadline);
        const concurso = world.concursos.find((each) => each.id === group.concursoId)!;

        expect(group.estado, label).toBe(
          estadoOf(
            { deadline, intencaoCancelamento: concurso.intencaoCancelamento },
            world.context.now,
          ),
        );

        if (search.estado.length > 0)
          expect([...search.estado, "prazoNaoIndicado"], label).toContain(group.estado);
      }

      const keys = list.groups.map((group) =>
        search.sort === "publicationDate"
          ? -Date.parse(group.publicationDate)
          : group.deadline === null
            ? Infinity
            : Date.parse(group.deadline),
      );

      expect(keys, label).toEqual(
        keys.toSorted((one, other) => (one === other ? 0 : one < other ? -1 : 1)),
      );
    }
  });

  it("H5 fixed point: searching again with the applied filters gives the same listing", async () => {
    for (const { seed, searchSeed } of runs) {
      const world = randomWorld(seed);
      const search = randomSearch(world, searchSeed);
      const { list } = await listing(world, search);

      const again: DiscoverySearch = {
        ...search,
        distanceKm: list.filters.distanceKm,
        valor: list.filters.valorApplied ? search.valor : {},
        entidadeIds: [...list.filters.entidadeIds],
        categorias: [...list.filters.categorias],
        placeIds: [...list.filters.placeIds],
      };

      // result verification
      expect((await listing(world, again)).list, `seed ${seed}/${searchSeed}`).toEqual(list);
    }
  });

  it("H6 monotonicity: a stricter estado, distance or valor never lists a lote the looser one hides", async () => {
    for (const { seed, searchSeed } of runs) {
      const world = randomWorld(seed);
      const search = randomSearch(world, searchSeed);
      const { list } = await listing(world, search);
      const ids = listedIds(list);
      const label = `seed ${seed}/${searchSeed}`;

      const stricter: DiscoverySearch[] = [
        { ...search, distanceKm: Math.floor(list.filters.distanceKm / 2) },
        ...(search.estado.length > 1 ? [{ ...search, estado: search.estado.slice(1) }] : []),
        ...(list.filters.valorApplied
          ? [{ ...search, valor: { min: (search.valor.min ?? 0) + 1000, max: search.valor.max } }]
          : [{ ...search, valor: { min: 1000 } }]),
      ].filter(
        (each) =>
          each.valor.min === undefined ||
          each.valor.max === undefined ||
          each.valor.min <= each.valor.max,
      );

      for (const each of stricter) {
        // result verification
        expect(isSubset(listedIds((await listing(world, each)).list), ids), label).toBe(true);
      }
    }
  });
});
