import type { Place, PlaceCatalogue } from "@prumod/shared/places";
import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import { categoriaOfLote } from "./loteCategoria.js";
import type { ListedLote, LoteWarning } from "./loteList.js";
import type { RadiusFilter } from "./RadiusFilter.js";

function warningsOf(lote: CandidateLoteReadModel): LoteWarning[] {
  const warnings: LoteWarning[] = [];

  if (lote.placeKind === "variosLocais" || lote.placeKind === "localizacaoDesconhecida")
    warnings.push(lote.placeKind);

  if (lote.valorCents === null) warnings.push("valorNaoIndicado");

  if (lote.concurso.lotesAlterados) warnings.push("lotesAlterados");

  if (lote.concurso.deadline === null) warnings.push("prazoNaoIndicado");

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
 * A lote as the listing and the consulta show it. The radius supplies its distance, so the
 * distance rule lives once, in RadiusFilter.
 */
export function listedLoteOf(
  lote: CandidateLoteReadModel,
  radius: RadiusFilter,
  places: PlaceCatalogue,
): ListedLote {
  const { categoria, origem } = categoriaOfLote(lote);

  return {
    id: lote.id,
    numero: lote.numero,
    obra: lote.obra,
    categoria,
    categoriaOrigem: origem,
    valorCents: lote.valorCents,
    place: placeNames(lote.placeId === null ? undefined : places.get(lote.placeId), places),
    distanceKm: radius.distanceKmOf(lote),
    pointApproximate: lote.pointApproximate,
    warnings: warningsOf(lote),
  };
}
