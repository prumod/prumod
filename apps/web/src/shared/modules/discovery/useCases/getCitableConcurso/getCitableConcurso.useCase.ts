import type { PlaceCatalogue } from "@prumod/shared/places";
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

/** A lote inside the radius, with the fields a citation can take its excerpt from. */
export type CitableLote = { readonly id: string; readonly numero: number; readonly obra: string };

/** The data a citation reads: only for a concurso inside the radius, and its lotes inside it. */
export type CitableConcurso = {
  readonly id: string;
  readonly titulo: string;
  readonly entidade: string;
  readonly plataforma: string | null;
  readonly texto: string;
  readonly anuncios: readonly CitableAnuncio[];
  readonly lotes: readonly CitableLote[];
};

/**
 * What a citation may read of a concurso. Outside the radius it gives no more than the title, the
 * distance from the company to the nearest lote, and the radius; no data of the concurso.
 */
export type CitableConcursoOutcome =
  | { readonly outcome: "shown"; readonly concurso: CitableConcurso }
  | {
      readonly outcome: "outsideRadius";
      readonly titulo: string;
      readonly distanceKm: number | null;
      readonly radiusKm: number;
    }
  | { readonly outcome: "notFound" };

/**
 * Reads a concurso's citable fields for the assistant's `cite`. The company's radius is the only
 * limit: the concurso is inside when one of its lotes is, and only the lotes inside it are read.
 */
export class GetCitableConcursoUseCase {
  constructor(private readonly dependencies: { lotes: LoteRepository; places: PlaceCatalogue }) {}

  async execute(context: ListLotesContext, concursoId: string): Promise<CitableConcursoOutcome> {
    const { lotes, places } = this.dependencies;
    const found = await lotes.findConcurso(context.company.id, concursoId);

    if (found === null) return { outcome: "notFound" };

    const radius = new RadiusFilter(context.company, places);
    const inside = found.lotes.filter((lote) => radius.admits(lote));

    if (inside.length === 0) {
      const distances = found.lotes.flatMap((lote) => {
        const distanceKm = radius.distanceKmOf(lote);

        return distanceKm === null ? [] : [distanceKm];
      });

      return {
        outcome: "outsideRadius",
        titulo: found.concurso.titulo,
        distanceKm: distances.length === 0 ? null : Math.min(...distances),
        radiusKm: context.company.radius,
      };
    }

    const { concurso } = found;

    return {
      outcome: "shown",
      concurso: {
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
      },
    };
  }
}
