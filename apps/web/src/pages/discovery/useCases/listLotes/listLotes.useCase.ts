import { POR_CLASSIFICAR } from "@prumod/shared/categorias";
import type { Place, PlaceCatalogue } from "@prumod/shared/places";
import { boundingBoxOf } from "../../domain/boundingBox.js";
import type { CandidateLote } from "../../domain/candidateLote.js";
import { estadoOf } from "../../domain/estado.js";
import type { ConcursoGroup, ListedLote, LoteList, LoteWarning } from "../../domain/loteList.js";
import { RadiusFilter } from "../../domain/radius.filter.js";
import type { SearchArea } from "../../domain/searchArea.js";
import type { LoteRepository } from "./lote.repository.js";

export type ListLotesContext = {
  /** The company the request is for: its location and radius. */
  readonly company: SearchArea;
  readonly now: Date;
};

const collator = new Intl.Collator("pt-PT");

function warningsOf(lote: CandidateLote): LoteWarning[] {
  const warnings: LoteWarning[] = [];

  if (lote.placeKind === "variosLocais" || lote.placeKind === "localizacaoDesconhecida")
    warnings.push(lote.placeKind);

  if (lote.valorCents === null) warnings.push("valorNaoIndicado");

  if (lote.concurso.lotesAlterados) warnings.push("lotesAlterados");

  return warnings;
}

/** The distrito, concelho and freguesia names of a lote's leaf; «Todo o país» fills the first. */
function placeNames(leaf: Place | undefined, places: PlaceCatalogue) {
  if (leaf === undefined) return { distrito: null, concelho: null, freguesia: null };

  const path = [...places.parentsOf(leaf.id).reverse(), leaf];

  return {
    distrito: path[0]?.name ?? null,
    concelho: path[1]?.name ?? null,
    freguesia: path[2]?.name ?? null,
  };
}

/**
 * The lotes within the company's radius, grouped by concurso: one narrowing query, then one pure
 * pass that decides the radius, the distance, the estado and the order.
 */
export class ListLotesUseCase {
  constructor(private readonly dependencies: { lotes: LoteRepository; places: PlaceCatalogue }) {}

  async execute(context: ListLotesContext): Promise<LoteList> {
    const { lotes, places } = this.dependencies;
    const radius = new RadiusFilter(context.company, places);
    const candidates = await lotes.findCandidates({ box: boundingBoxOf(context.company) });

    const groups = new Map<string, { concurso: CandidateLote["concurso"]; listed: ListedLote[] }>();

    for (const lote of candidates) {
      if (!radius.admits(lote)) continue;

      const group = groups.get(lote.concurso.id) ?? { concurso: lote.concurso, listed: [] };

      group.listed.push({
        id: lote.id,
        numero: lote.numero,
        obra: lote.obra,
        categoria: lote.categoriaCpv ?? POR_CLASSIFICAR,
        valorCents: lote.valorCents,
        place: placeNames(lote.placeId === null ? undefined : places.get(lote.placeId), places),
        distanceKm: radius.distanceKmOf(lote),
        pointApproximate: lote.pointApproximate,
        warnings: warningsOf(lote),
      });
      groups.set(lote.concurso.id, group);
    }

    const ordered: ConcursoGroup[] = [...groups.values()]
      .sort(
        (one, other) =>
          other.concurso.publicationDate.localeCompare(one.concurso.publicationDate) ||
          collator.compare(one.concurso.titulo, other.concurso.titulo) ||
          one.concurso.id.localeCompare(other.concurso.id),
      )
      .map(({ concurso, listed }) => ({
        concursoId: concurso.id,
        titulo: concurso.titulo,
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline === null ? null : concurso.deadline.toISOString(),
        estado: estadoOf(concurso, context.now),
        lotes: listed.sort((one, other) => one.numero - other.numero),
      }));

    return { count: ordered.reduce((sum, group) => sum + group.lotes.length, 0), groups: ordered };
  }
}
