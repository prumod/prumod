import { PlaceCatalogue } from "@prumod/shared/places";
import type { CategoriaId } from "@prumod/shared/categorias";
import type { RecolhaRun } from "@prumod/shared/recolha";
import type { PublicLoteReadModel } from "../../../domain/candidateLote.readModel.js";
import type { AnuncioRecord } from "../../../domain/concurso.js";
import type { ConcursoReadModel } from "../../../domain/concurso.readModel.js";
import type { RecolhaReadModel } from "../../../domain/recolha.readModel.js";

const EARTH_RADIUS_KM = 6371.0088;

const places = PlaceCatalogue.caop2025();

export type PlaceSeed =
  | { distrito: string; concelho: string; freguesia: string }
  | { kmFromCompany: number }
  | { unplaced: "variosLocais" | "localizacaoDesconhecida" };

export type LoteSeed = {
  concurso: string;
  numero: number;
  obra: string;
  place: PlaceSeed;
  valorCents: number | null;
  prazoExecucaoDias: number | null;
  categoria: CategoriaId | null;
};

export type AnuncioSeed = {
  altera: boolean;
  numero: string | null;
  publicationDate: string;
  link: string | null;
  motivo: string | null;
  descricaoAlteracoes?: string | null;
};

export type ConcursoSeed = {
  entidade: string;
  plataforma: string | null;
  texto?: string;
  publicationDate: string;
  deadline: Date | null;
  intencaoCancelamento: boolean;
  lotesAlterados: boolean;
  anuncios: AnuncioSeed[];
};

export type SeedIds = {
  concurso(titulo: string): string;
  lote(titulo: string, numero: number): string;
  anuncio(titulo: string, numero: string | null): string;
  entidade(designacao: string): string;
};

export type DiscoverySeed = {
  company: { location: { latitude: number; longitude: number } };
  concursos: ReadonlyMap<string, ConcursoSeed>;
  lotes: readonly LoteSeed[];
  recolhas: ReadonlyMap<string, RecolhaRun>;
};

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
