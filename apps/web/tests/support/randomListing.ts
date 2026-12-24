import type { CategoriaId } from "@prumod/shared/categorias";
import { PlaceCatalogue, type Place } from "@prumod/shared/places";
import { Alvara } from "../../src/shared/modules/company/company.js";
import {
  Distance,
  filterCategorias,
  filterEstados,
  lisbonDate,
  sorts,
  type ConcursoReadModel,
  type DiscoverySearch,
  type ListLotesContext,
  type Narrowing,
  type PublicLoteReadModel,
} from "../../src/shared/modules/discovery/discovery.js";

// A seeded generator of listing worlds and searches for the formal checks of `ListLotesUseCase`
// (docs/research/formal-discovery-listing.md). Every world is what the collector could store: the
// lote_* check constraints hold, a lote's point is its place's catalogue point, and (concurso,
// numero) is unique. The same seed gives the same world, so a failure repeats.

const DAY = 24 * 60 * 60 * 1000;

export type Random = () => number;

/** Mulberry32: a 32-bit seeded generator, uniform on [0, 1). */
export function seeded(seed: number): Random {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const integer = (random: Random, from: number, to: number) =>
  from + Math.floor(random() * (to - from + 1));

const pick = <T>(random: Random, items: readonly T[]): T =>
  items[integer(random, 0, items.length - 1)]!;

const chance = (random: Random, probability: number) => random() < probability;

const subset = <T>(random: Random, items: readonly T[], probability = 0.5) =>
  items.filter(() => chance(random, probability));

/** A uuid-shaped id from the generator, so Postgres accepts it and the seed fixes it. */
function uuidOf(random: Random) {
  const hex = Array.from({ length: 32 }, () => integer(random, 0, 15).toString(16)).join("");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}

const places = PlaceCatalogue.caop2025();

const distritos = places.roots().filter((place) => place.kind === "distrito");

const concelhos = distritos.flatMap((distrito) =>
  places.childrenOf(distrito.id).filter((place) => place.kind === "concelho"),
);

const freguesias = concelhos.flatMap((concelho) =>
  places.childrenOf(concelho.id).filter((place) => place.kind === "freguesia"),
);

const pointOf = (place: Place) => places.pointOf(place.id)!;

export type ListingWorld = {
  readonly seed: number;
  readonly context: ListLotesContext;
  readonly lotes: PublicLoteReadModel[];
  readonly concursos: ConcursoReadModel[];
  readonly entidades: readonly { readonly id: string; readonly designacao: string }[];
  /** The viewing company's manual categorias, by lote id. */
  readonly manual: ReadonlyMap<string, CategoriaId>;
  /** The place ids a search may choose: places of the world's lotes, and some far away. */
  readonly placeChoices: readonly string[];
};

// Instants around Lisbon midnight in winter (UTC+0) and summer (UTC+1), and a plain morning.
const nows = ["2026-12-02T10:00:00Z", "2026-12-02T23:59:30Z", "2026-07-15T23:30:00Z"];

const titles = ["Reabilitação da escola", "Pavimentação", "Escola básica", "Ábside da igreja"];

const designacoes = [
  "Município de Évora",
  "Câmara Municipal de Leiria",
  "Freguesia de Óbidos",
  "Águas do Centro",
  "município de Alcobaça",
];

const categoriaIds: readonly CategoriaId[] = ["1", "2", "3", "4", "5"];

/** A lote's place as `placeLote` in the collector sets it, near the company more often than not. */
function placeOf(
  random: Random,
  nearby: readonly Place[],
): Pick<
  PublicLoteReadModel,
  "placeKind" | "placeId" | "distritoCode" | "latitude" | "longitude" | "pointApproximate"
> {
  const freguesia = nearby[Math.floor(nearby.length * random() ** 3)]!;
  const concelho = places.get(freguesia.parent!)!;
  const distritoCode = concelho.parent!;
  const roll = random();

  const none = { latitude: null, longitude: null, pointApproximate: false } as const;

  if (roll < 0.07)
    return { placeKind: "localizacaoDesconhecida", placeId: null, distritoCode: null, ...none };

  if (roll < 0.14) return { placeKind: "variosLocais", placeId: null, distritoCode: null, ...none };

  if (roll < 0.19)
    return { placeKind: "todoPais", placeId: "pais:todo", distritoCode: null, ...none };

  if (roll < 0.29)
    return { placeKind: "todoDistrito", placeId: `${distritoCode}:todo`, distritoCode, ...none };

  if (roll < 0.39)
    return {
      placeKind: "todoConcelho",
      placeId: `${concelho.id}:todo`,
      distritoCode,
      ...pointOf(concelho),
      pointApproximate: false,
    };

  if (roll < 0.49)
    return {
      placeKind: "freguesiaPorIdentificar",
      placeId: `${concelho.id}:porIdentificar`,
      distritoCode,
      ...pointOf(concelho),
      pointApproximate: true,
    };

  return {
    placeKind: "freguesia",
    placeId: freguesia.id,
    distritoCode,
    ...pointOf(freguesia),
    pointApproximate: false,
  };
}

/** A deadline near now, often on the edges the estado and the narrowing compare against. */
function deadlineOf(random: Random, now: Date): Date | null {
  if (chance(random, 0.2)) return null;

  const edges = [-DAY - 1, -DAY, -DAY + 1, -1, 0, 1, DAY];

  const offset = chance(random, 0.35) ? pick(random, edges) : integer(random, -5 * DAY, 5 * DAY);

  return new Date(now.getTime() + offset);
}

export function randomWorld(
  seed: number,
  concursoCount = integer(seeded(seed), 4, 30),
): ListingWorld {
  const random = seeded(seed * 7919 + 1);
  const now = new Date(pick(random, nows));
  const home = pick(random, freguesias);
  const location = pointOf(home);
  const radius = pick(random, [5, 20, 50, 100]);

  const nearby = freguesias.toSorted(
    (one, other) =>
      Distance.between(location, pointOf(one)) - Distance.between(location, pointOf(other)),
  );

  const alvara = chance(random, 0.5)
    ? undefined
    : Alvara.make(
        subset(random, [
          { subcategoria: "1.1", classe: 3 },
          { subcategoria: "2.1", classe: 2 },
          { subcategoria: "4.1", classe: 5 },
        ]),
      );

  // The world's seed in the designação keeps it unique when several worlds share a database.
  const entidades = designacoes
    .slice(0, integer(random, 1, designacoes.length))
    .map((designacao) => ({
      id: uuidOf(random),
      designacao: `${designacao} ${seed}`,
    }));

  const concursos: ConcursoReadModel[] = [];
  const lotes: PublicLoteReadModel[] = [];
  const manual = new Map<string, CategoriaId>();

  for (let index = 0; index < concursoCount; index += 1) {
    const entidade = pick(random, entidades);
    const publicationDate = lisbonDate(new Date(now.getTime() - integer(random, 0, 10) * DAY));

    const concurso: ConcursoReadModel = {
      id: uuidOf(random),
      titulo: pick(random, titles),
      entidade: entidade.designacao,
      plataforma: null,
      texto: "",
      publicationDate,
      deadline: deadlineOf(random, now),
      alterado: chance(random, 0.2),
      intencaoCancelamento: chance(random, 0.1),
      lotesAlterados: chance(random, 0.1),
      anuncios: [
        {
          id: uuidOf(random),
          isCurrent: true,
          numero: null,
          publicationDate,
          link: null,
          altera: false,
          motivo: null,
          descricaoAlteracoes: null,
        },
      ],
    };

    concursos.push(concurso);

    const lotesOfConcurso = integer(random, 1, 4);

    for (let numero = 1; numero <= lotesOfConcurso; numero += 1) {
      const lote: PublicLoteReadModel = {
        id: uuidOf(random),
        numero,
        obra: `Obra ${index}.${numero}`,
        ...placeOf(random, nearby),
        valorCents: chance(random, 0.2) ? null : integer(random, 0, 1000) * 10_000,
        prazoExecucaoDias: null,
        categoriaCpv: chance(random, 0.25) ? null : pick(random, categoriaIds),
        concurso: {
          id: concurso.id,
          titulo: concurso.titulo,
          entidadeId: entidade.id,
          entidadeDesignacao: entidade.designacao,
          publicationDate,
          deadline: concurso.deadline,
          alterado: concurso.alterado,
          intencaoCancelamento: concurso.intencaoCancelamento,
          lotesAlterados: concurso.lotesAlterados,
        },
      };

      lotes.push(lote);

      if (chance(random, 0.15)) manual.set(lote.id, pick(random, categoriaIds));
    }
  }

  const placeChoices = [
    ...new Set([
      ...lotes.flatMap((lote) =>
        lote.placeId === null
          ? []
          : [lote.placeId, ...places.parentsOf(lote.placeId).map((place) => place.id)],
      ),
      pick(random, freguesias).id,
      pick(random, concelhos).id,
      pick(random, distritos).id,
    ]),
  ];

  return {
    seed,
    context: { company: { id: uuidOf(random), location, radius, alvara }, now },
    lotes,
    concursos,
    entidades,
    manual,
    placeChoices,
  };
}

/** A search over a world, with the inverted ranges, unknown ids and edge dates a URL can carry. */
export function randomSearch(world: ListingWorld, seed: number): DiscoverySearch {
  const random = seeded(seed * 104729 + world.seed);
  const now = world.context.now.getTime();

  const date = (fromDays: number, toDays: number) =>
    lisbonDate(new Date(now + integer(random, fromDays, toDays) * DAY));

  const maybe = <T>(value: () => T) => (chance(random, 0.5) ? value() : undefined);

  const euros = () => integer(random, 0, 1000) * 100;

  const entidadeIds = [
    ...subset(
      random,
      world.entidades.map((entidade) => entidade.id),
      0.3,
    ),
    ...(chance(random, 0.15) ? [uuidOf(random)] : []),
  ];

  return {
    distanceKm: maybe(() => integer(random, 0, world.context.company.radius + 10)),
    publicationDate: { from: maybe(() => date(-12, 1)), to: maybe(() => date(-12, 1)) },
    deadline: { from: maybe(() => date(-6, 6)), to: maybe(() => date(-6, 6)) },
    estado: subset(random, filterEstados),
    valor: { min: maybe(euros), max: maybe(euros) },
    entidadeIds,
    categorias: subset(random, filterCategorias, 0.3),
    placeIds: chance(random, 0.4) ? subset(random, world.placeChoices, 0.1).slice(0, 50) : [],
    sort: pick(random, sorts),
  };
}

/**
 * The SQL narrowing of `DrizzleLoteRepository.findCandidates`, as a predicate on whole lists: every
 * lote of a concurso with a lote inside the box or without a point, within the publication dates,
 * and, when set, without a prazo, with a prazo after the instant, or with intenção de cancelamento.
 */
export function narrowed<Lote extends PublicLoteReadModel>(
  lotes: readonly Lote[],
  narrowing: Narrowing,
) {
  const { box, publicationDate, deadlineNotBefore } = narrowing;

  const located = new Set(
    lotes.flatMap((lote) =>
      lote.latitude === null ||
      (lote.latitude >= box.minLatitude &&
        lote.latitude <= box.maxLatitude &&
        lote.longitude! >= box.minLongitude &&
        lote.longitude! <= box.maxLongitude)
        ? [lote.concurso.id]
        : [],
    ),
  );

  return lotes.filter(
    ({ concurso }) =>
      located.has(concurso.id) &&
      (publicationDate.from === undefined || concurso.publicationDate >= publicationDate.from) &&
      (publicationDate.to === undefined || concurso.publicationDate <= publicationDate.to) &&
      (deadlineNotBefore === null ||
        concurso.deadline === null ||
        concurso.deadline.getTime() > deadlineNotBefore.getTime() ||
        concurso.intencaoCancelamento),
  );
}
