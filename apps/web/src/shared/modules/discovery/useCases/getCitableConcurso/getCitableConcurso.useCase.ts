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

/** A lote the radius leaves outside: its id and its distance, and nothing of its data. */
export type OutsideLote = { readonly id: string; readonly distanceKm: number | null };

/** The data a citation reads: only for a concurso inside the radius, and its lotes inside it. */
export type CitableConcurso = {
  readonly id: string;
  readonly titulo: string;
  readonly entidade: string;
  readonly plataforma: string | null;
  readonly texto: string;
  readonly anuncios: readonly CitableAnuncio[];
  readonly lotes: readonly CitableLote[];
  /** The lotes the radius leaves outside, so that a citation of one is refused as outside the radius. */
  readonly outsideLotes: readonly OutsideLote[];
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
 * A concurso as a citation's origin shows it: its título and anúncios, and each lote with whether
 * the radius admits it. It carries no texto, entidade or plataforma. Outside the radius a lote gives
 * no numero, and a concurso with no lote inside gives no anúncios.
 */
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
  /** The distance from the company to the nearest of its lotes; null when no lote has a point. */
  readonly nearestKm: number | null;
};

/** The nearest of these distances, or null when none is known. */
function nearestOf(distances: readonly (number | null)[]): number | null {
  const known = distances.filter((distance): distance is number => distance !== null);

  return known.length === 0 ? null : Math.min(...known);
}

/**
 * Reads concursos for the assistant's citations. The company's radius is the only limit: a concurso
 * is inside when one of its lotes is, and only the lotes inside it are read as data.
 */
export class GetCitableConcursoUseCase {
  constructor(private readonly dependencies: { lotes: LoteRepository; places: PlaceCatalogue }) {}

  /** One concurso in full, for `cite` to check an excerpt against its field's text. */
  async execute(context: ListLotesContext, concursoId: string): Promise<CitableConcursoOutcome> {
    const { lotes, places } = this.dependencies;
    const found = await lotes.findConcurso(context.company.id, concursoId);

    if (found === null) return { outcome: "notFound" };

    const radius = new RadiusFilter(context.company, places);
    const inside = found.lotes.filter((lote) => radius.admits(lote));

    const outsideLotes = found.lotes
      .filter((lote) => !radius.admits(lote))
      .map((lote) => ({ id: lote.id, distanceKm: radius.distanceKmOf(lote) }));

    if (inside.length === 0) {
      return {
        outcome: "outsideRadius",
        titulo: found.concurso.titulo,
        distanceKm: nearestOf(outsideLotes.map((lote) => lote.distanceKm)),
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
        outsideLotes,
      },
    };
  }

  /** The summaries of these concursos in one batch; an id matching no concurso is omitted. */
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

      // A concurso is inside when one of its lotes is, as in `execute`; outside, it gives no anúncio.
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
