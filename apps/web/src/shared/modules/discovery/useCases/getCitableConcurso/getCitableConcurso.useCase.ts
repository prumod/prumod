import { err, ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import { ConcursoNotFound } from "../../domain/exceptions/concursoNotFound.exception.js";
import { ConcursoOutsideRadius } from "../../domain/exceptions/concursoOutsideRadius.exception.js";
import { RadiusFilter } from "../../domain/RadiusFilter.js";
import type { LoteRepository } from "../../repos/lote/lote.repository.js";
import type { ListLotesContext } from "../listLotes/listLotes.useCase.js";

export type CitableAnuncio = {
  readonly id: string;
  readonly isCurrent: boolean;
  readonly numero: string | null;
  readonly altera: boolean;
  readonly descricaoAlteracoes: string | null;
};

export type CitableLote = { readonly id: string; readonly numero: number; readonly obra: string };

export type OutsideLote = { readonly id: string; readonly distanceKm: number | null };

export type CitableConcurso = {
  readonly id: string;
  readonly titulo: string;
  readonly entidade: string;
  readonly plataforma: string | null;
  readonly texto: string;
  readonly anuncios: readonly CitableAnuncio[];
  readonly lotes: readonly CitableLote[];
  readonly outsideLotes: readonly OutsideLote[];
};

export type CitableConcursoSummary = {
  readonly id: string;
  readonly titulo: string;
  readonly anuncios: readonly { readonly id: string; readonly numero: string | null }[];
  readonly lotes: readonly {
    readonly id: string;
    readonly numero: number | null;
    readonly insideRadius: boolean;
    readonly distanceKm: number | null;
  }[];
  readonly nearestKm: number | null;
};

function nearestOf(distances: readonly (number | null)[]): number | null {
  const known = distances.filter((distance): distance is number => distance !== null);

  return known.length === 0 ? null : Math.min(...known);
}

export class GetCitableConcursoUseCase {
  constructor(private readonly dependencies: { lotes: LoteRepository; places: PlaceCatalogue }) {}

  async execute(
    context: ListLotesContext,
    concursoId: string,
  ): Promise<Result<CitableConcurso, ConcursoNotFound | ConcursoOutsideRadius>> {
    const { lotes, places } = this.dependencies;
    const found = await lotes.findConcurso(context.company.id, concursoId);

    if (found === null) return err(new ConcursoNotFound(context.company.radius));

    const radius = new RadiusFilter(context.company, places);
    const inside = found.lotes.filter((lote) => radius.admits(lote));

    const outsideLotes = found.lotes
      .filter((lote) => !radius.admits(lote))
      .map((lote) => ({ id: lote.id, distanceKm: radius.distanceKmOf(lote) }));

    if (inside.length === 0) {
      return err(
        new ConcursoOutsideRadius(context.company.radius, radius.nearestDistanceKmOf(found.lotes)),
      );
    }

    const { concurso } = found;

    return ok({
      id: concurso.id,
      titulo: concurso.titulo,
      entidade: concurso.entidade,
      plataforma: concurso.plataforma,
      texto: concurso.texto,
      anuncios: concurso.anuncios.map((anuncio) => ({
        id: anuncio.id,
        isCurrent: anuncio.isCurrent,
        numero: anuncio.numero,
        altera: anuncio.altera,
        descricaoAlteracoes: anuncio.descricaoAlteracoes,
      })),
      lotes: inside
        .map((lote) => ({ id: lote.id, numero: lote.numero, obra: lote.obra }))
        .toSorted((one, other) => one.numero - other.numero),
      outsideLotes,
    });
  }

  async executeMany(
    context: ListLotesContext,
    concursoIds: readonly string[],
  ): Promise<CitableConcursoSummary[]> {
    const { lotes, places } = this.dependencies;
    const radius = new RadiusFilter(context.company, places);
    const found = await lotes.findConcursoSummaries(concursoIds);

    return found.map((concurso) => {
      const lotesOf = concurso.lotes.map((lote) => {
        const insideRadius = radius.admits(lote);

        return {
          id: lote.id,
          numero: insideRadius ? lote.numero : null,
          insideRadius,
          distanceKm: radius.distanceKmOf(lote),
        };
      });

      const inside = lotesOf.some((lote) => lote.insideRadius);

      return {
        id: concurso.id,
        titulo: concurso.titulo,
        anuncios: inside ? concurso.anuncios : [],
        lotes: lotesOf,
        nearestKm: nearestOf(lotesOf.map((lote) => lote.distanceKm)),
      };
    });
  }
}
