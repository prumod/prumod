import { PlaceCatalogue } from "@prumod/shared/places";
import type { CategoriaId } from "@prumod/shared/categorias";
import type { RecolhaRun } from "@prumod/shared/recolha";
import type { PublicLoteReadModel } from "../../../domain/candidateLote.readModel.js";
import type { AnuncioRecord } from "../../../domain/concurso.js";
import type { ConcursoReadModel } from "../../../domain/concurso.readModel.js";
import type { RecolhaReadModel } from "../../../domain/recolha.readModel.js";

// The mean Earth radius the listing measures on, in km.
const EARTH_RADIUS_KM = 6371.0088;

const places = PlaceCatalogue.caop2025();

/** Where a lote is: the names an anúncio prints, a distance from the company, or no known place. */
export type PlaceSeed =
  | { distrito: string; concelho: string; freguesia: string }
  | { kmFromCompany: number }
  | { unplaced: "variosLocais" | "localizacaoDesconhecida" };

export type LoteSeed = {
  concurso: string;
  numero: number;
  obra: string;
  place: PlaceSeed;
  /** Null is «Valor não indicado no anúncio». */
  valorCents: number | null;
  /** Null is «Prazo de execução não indicado no anúncio». */
  prazoExecucaoDias: number | null;
  categoria: CategoriaId | null;
};

/** One anúncio of a concurso as the Given table names it. */
export type AnuncioSeed = {
  /** True when this anúncio alters the concurso's original one: an alteração. */
  altera: boolean;
  numero: string | null;
  publicationDate: string;
  link: string | null;
  motivo: string | null;
  /** The alteração's «descrição das alterações», when it has one. */
  descricaoAlteracoes?: string | null;
};

export type ConcursoSeed = {
  entidade: string;
  plataforma: string | null;
  /** The current anúncio's text, without section 28. */
  texto?: string;
  publicationDate: string;
  deadline: Date | null;
  intencaoCancelamento: boolean;
  lotesAlterados: boolean;
  anuncios: AnuncioSeed[];
};

/** The ids a seed's rows carry: random in the tests' worlds, derived from the names in the dev seed. */
export type SeedIds = {
  concurso(titulo: string): string;
  lote(titulo: string, numero: number): string;
  anuncio(titulo: string, numero: string | null): string;
  entidade(designacao: string): string;
};

/** What a seed describes, by the names a person reads. */
export type DiscoverySeed = {
  /** Where the company is: a lote seeded by `kmFromCompany` lies due north of it. */
  company: { location: { latitude: number; longitude: number } };
  concursos: ReadonlyMap<string, ConcursoSeed>;
  lotes: readonly LoteSeed[];
  recolhas: ReadonlyMap<string, RecolhaRun>;
};

/** What the repositories read, and what `insertDiscoveryRows` writes. */
export type DiscoveryRows = {
  lotes: PublicLoteReadModel[];
  concursos: ConcursoReadModel[];
  recolhas: RecolhaReadModel[];
};

type Resolved = Pick<
  PublicLoteReadModel,
  "placeKind" | "placeId" | "distritoCode" | "latitude" | "longitude" | "pointApproximate"
>;

const todos = /^todos$/i;
const todas = /^todas$/i;

/** Places a lote like the collector does, from the names an anúncio prints. */
function resolve(place: PlaceSeed, company: DiscoverySeed["company"]): Resolved {
  if ("unplaced" in place)
    return {
      placeKind: place.unplaced,
      placeId: null,
      distritoCode: null,
      latitude: null,
      longitude: null,
      pointApproximate: false,
    };

  if ("kmFromCompany" in place) {
    // A lote due north of the company: a meridian arc is exactly distance / radius radians long.
    const degrees = ((place.kmFromCompany / EARTH_RADIUS_KM) * 180) / Math.PI;

    return {
      placeKind: "freguesia",
      placeId: "100934",
      distritoCode: "10",
      latitude: company.location.latitude + degrees,
      longitude: company.location.longitude,
      pointApproximate: false,
    };
  }

  if (todos.test(place.distrito))
    return {
      placeKind: "todoPais",
      placeId: "pais:todo",
      distritoCode: null,
      latitude: null,
      longitude: null,
      pointApproximate: false,
    };

  const distrito = places.findDistrito(place.distrito);

  if (distrito === undefined) throw new Error("Unknown distrito: " + place.distrito);

  if (todos.test(place.concelho))
    return {
      placeKind: "todoDistrito",
      placeId: `${distrito.id}:todo`,
      distritoCode: distrito.id,
      latitude: null,
      longitude: null,
      pointApproximate: false,
    };

  const concelho = places.findConcelho(distrito.id, place.concelho);
  const concelhoPoint = concelho && places.pointOf(concelho.id);

  if (concelho === undefined || concelhoPoint === undefined)
    throw new Error("Unknown concelho: " + place.concelho);

  if (todas.test(place.freguesia))
    return {
      placeKind: "todoConcelho",
      placeId: `${concelho.id}:todo`,
      distritoCode: distrito.id,
      latitude: concelhoPoint.latitude,
      longitude: concelhoPoint.longitude,
      pointApproximate: false,
    };

  const freguesia = places.findFreguesia(concelho.id, place.freguesia);
  const freguesiaPoint = freguesia && places.pointOf(freguesia.id);

  // A freguesia that the CAOP does not have, such as a união das freguesias, uses the concelho's point.
  if (freguesia === undefined || freguesiaPoint === undefined)
    return {
      placeKind: "freguesiaPorIdentificar",
      placeId: `${concelho.id}:porIdentificar`,
      distritoCode: distrito.id,
      latitude: concelhoPoint.latitude,
      longitude: concelhoPoint.longitude,
      pointApproximate: true,
    };

  return {
    placeKind: "freguesia",
    placeId: freguesia.id,
    distritoCode: distrito.id,
    latitude: freguesiaPoint.latitude,
    longitude: freguesiaPoint.longitude,
    pointApproximate: false,
  };
}

/** The rows a seed describes, with the ids `ids` gives them: concursos, their anúncios, lotes and recolhas. */
export function discoveryRowsOf(seed: DiscoverySeed, ids: SeedIds): DiscoveryRows {
  const concursos = [...seed.concursos].map(([titulo, concurso]) => ({
    id: ids.concurso(titulo),
    titulo,
    entidade: concurso.entidade,
    plataforma: concurso.plataforma,
    texto: concurso.texto ?? "",
    publicationDate: concurso.publicationDate,
    deadline: concurso.deadline,
    alterado: concurso.anuncios.some((anuncio) => anuncio.altera),
    intencaoCancelamento: concurso.intencaoCancelamento,
    lotesAlterados: concurso.lotesAlterados,
    anuncios: concurso.anuncios
      .toSorted((one, other) => one.publicationDate.localeCompare(other.publicationDate))
      .map((anuncio, index, all): AnuncioRecord => ({
        id: ids.anuncio(titulo, anuncio.numero),
        // The chain head: the last anúncio in publication order (the insert marks the same one).
        isCurrent: index === all.length - 1,
        numero: anuncio.numero,
        publicationDate: anuncio.publicationDate,
        link: anuncio.link,
        altera: anuncio.altera,
        motivo: anuncio.motivo,
        descricaoAlteracoes: anuncio.descricaoAlteracoes ?? null,
      })),
  }));

  const byTitulo = new Map(concursos.map((concurso) => [concurso.titulo, concurso]));

  const lotes = seed.lotes.map((lote): PublicLoteReadModel => {
    const concurso = byTitulo.get(lote.concurso)!;

    return {
      id: ids.lote(lote.concurso, lote.numero),
      numero: lote.numero,
      obra: lote.obra,
      ...resolve(lote.place, seed.company),
      valorCents: lote.valorCents,
      prazoExecucaoDias: lote.prazoExecucaoDias,
      categoriaCpv: lote.categoria,
      concurso: {
        id: concurso.id,
        titulo: concurso.titulo,
        entidadeId: ids.entidade(concurso.entidade),
        entidadeDesignacao: concurso.entidade,
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline,
        alterado: concurso.alterado,
        intencaoCancelamento: concurso.intencaoCancelamento,
        lotesAlterados: concurso.lotesAlterados,
      },
    };
  });

  const recolhas = [...seed.recolhas].map(([publicationDate, run]) => ({
    publicationDate,
    ...run,
  }));

  return { lotes, concursos, recolhas };
}
