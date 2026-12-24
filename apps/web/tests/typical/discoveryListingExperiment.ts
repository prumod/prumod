/// <reference types="node" />
import { PlaceCatalogue } from "@prumod/shared/places";
import {
  defaultSearch,
  Distance,
  InMemoryLoteRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  type ListLotesContext,
  type PublicLoteReadModel,
} from "../../src/shared/modules/discovery/discovery.js";
import { randomWorld } from "../support/randomListing.js";

// The experiments of docs/research/formal-discovery-listing.md (E1 to E3). Run from apps/web:
//   npx tsx tests/typical/discoveryListingExperiment.ts
// It prints one JSON document. Times depend on the host; the slope and the counts do not.

const places = PlaceCatalogue.caop2025();

function useCaseOver(lotes: readonly PublicLoteReadModel[]) {
  return new ListLotesUseCase({
    lotes: new InMemoryLoteRepositorySpy(lotes),
    recolhas: new InMemoryRecolhaRepositorySpy([]),
    places,
  });
}

// Count the haversine evaluations: Distance is a plain object, so its method can be wrapped.
let haversines = 0;
const between = Distance.between;

Distance.between = (from, to) => {
  haversines += 1;

  return between(from, to);
};

const median = (values: number[]) =>
  values.toSorted((one, other) => one - other)[Math.floor(values.length / 2)]!;

/** E1 and E2: the time and the haversines of one listing, by the number of candidate lotes. */
async function scaling() {
  // Concursos average 2.5 lotes; a radius of 100 km over random places keeps a mix inside and out.
  const world = randomWorld(7, 16_000);
  const search = { ...defaultSearch, estado: [] };

  const context: ListLotesContext = {
    ...world.context,
    company: { ...world.context.company, radius: 100 },
  };

  const rows = [];

  for (const size of [0, 1_000, 2_000, 5_000, 10_000, 20_000, 40_000]) {
    const lotes = world.lotes.slice(0, size);
    const useCase = useCaseOver(lotes);

    await useCase.execute(context, search);

    haversines = 0;
    const list = (await useCase.execute(context, search)).getOrThrow();
    const perRun = haversines;

    const times = [];

    for (let run = 0; run < 7; run += 1) {
      const started = performance.now();

      await useCase.execute(context, search);
      times.push(performance.now() - started);
    }

    rows.push({
      candidates: lotes.length,
      listed: list.count,
      groups: list.groups.length,
      medianMs: Number(median(times).toFixed(2)),
      haversines: perRun,
    });
  }

  // Least squares of log(time) on log(n), over the sizes from 5 000 up, where the per-lote pass
  // outweighs the fixed place-tree cost.
  const large = rows.filter((row) => row.candidates >= 5_000);
  const xs = large.map((row) => Math.log(row.candidates));
  const ys = large.map((row) => Math.log(row.medianMs));
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;

  const slope =
    xs.reduce((sum, x, index) => sum + (x - meanX) * (ys[index]! - meanY), 0) /
    xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0);

  const base = rows[0]!.haversines;

  return {
    rows,
    logLogSlope: Number(slope.toFixed(3)),
    // Haversines above the place tree's fixed cost, per candidate and per listed lote.
    haversinesPerCandidate:
      rows.at(-1)!.candidates === 0
        ? null
        : Number(((rows.at(-1)!.haversines - base) / rows.at(-1)!.candidates).toFixed(3)),
    placeTreeHaversines: base,
  };
}

/**
 * E3: the weakest assumption of the place-tree conservation law (H3). A lote whose stored point is
 * not its place's catalogue point, as after a CAOP edition moves a freguesia's point, is listed by
 * its point but counted in the tree by its place.
 */
async function caopDrift() {
  const leiria = { latitude: 39.7436, longitude: -8.8071 };
  const braganca = places.findDistrito("Bragança")!;
  const concelho = places.childrenOf(braganca.id).find((place) => place.kind === "concelho")!;
  const far = places.childrenOf(concelho.id).find((place) => place.kind === "freguesia")!;

  const lote: PublicLoteReadModel = {
    id: "drifted",
    numero: 1,
    obra: "Obra",
    placeKind: "freguesia",
    placeId: far.id,
    distritoCode: braganca.id,
    ...leiria,
    pointApproximate: false,
    valorCents: 100_000,
    prazoExecucaoDias: null,
    categoriaCpv: "1",
    concurso: {
      id: "concurso",
      titulo: "Concurso",
      entidadeId: "entidade",
      entidadeDesignacao: "Município",
      publicationDate: "2026-12-02",
      deadline: null,
      alterado: false,
      intencaoCancelamento: false,
      lotesAlterados: false,
    },
  };

  const context: ListLotesContext = {
    company: { id: "company", location: leiria, radius: 50 },
    now: new Date("2026-12-02T10:00:00Z"),
  };

  const unfiltered = (await useCaseOver([lote]).execute(context, defaultSearch)).getOrThrow();

  const byPlace = (
    await useCaseOver([lote]).execute(context, { ...defaultSearch, placeIds: [far.id] })
  ).getOrThrow();

  const tree = unfiltered.placeTree;

  return {
    lote: {
      placeId: far.id,
      place: far.name,
      storedPoint: leiria,
      catalogueKm: Distance.rounded(between(leiria, places.pointOf(far.id)!)),
    },
    listed: unfiltered.count,
    treeTotal: tree.lotes + tree.children.reduce((sum, child) => sum + child.lotes, 0),
    placeFilterApplied: byPlace.filters.placeIds,
    listedWhenItsPlaceIsChosen: byPlace.count,
  };
}

console.log(
  JSON.stringify(
    {
      runtime: process.version,
      generatedAt: new Date().toISOString(),
      scaling: await scaling(),
      caopDrift: await caopDrift(),
    },
    null,
    2,
  ),
);
