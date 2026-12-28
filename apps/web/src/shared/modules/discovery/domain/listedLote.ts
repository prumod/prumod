import type { PlaceCatalogue } from "@prumod/shared/places";
import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import { categoriaOfLote } from "./loteCategoria.js";
import type { ListedLote, LoteWarning } from "./loteList.js";
import type { RadiusFilter } from "./RadiusFilter.js";

const NULL_PLACE_NAMES: ListedLote["place"] = Object.freeze({
  distrito: null,
  concelho: null,
  freguesia: null,
});

const placeNamesCache = new WeakMap<PlaceCatalogue, ReadonlyMap<string, ListedLote["place"]>>();

function placeNamesMap(places: PlaceCatalogue): ReadonlyMap<string, ListedLote["place"]> {
  let map = placeNamesCache.get(places);

  if (map !== undefined) return map;

  const built = new Map<string, ListedLote["place"]>();

  for (const root of places.roots()) {
    built.set(root.id, Object.freeze({ distrito: root.name, concelho: null, freguesia: null }));

    if (root.kind !== "distrito") continue;

    for (const child of places.childrenOf(root.id)) {
      built.set(
        child.id,
        Object.freeze({ distrito: root.name, concelho: child.name, freguesia: null }),
      );

      if (child.kind !== "concelho") continue;

      for (const leaf of places.childrenOf(child.id)) {
        built.set(
          leaf.id,
          Object.freeze({ distrito: root.name, concelho: child.name, freguesia: leaf.name }),
        );
      }
    }
  }

  placeNamesCache.set(places, built);
  map = built;

  return map;
}

function warningsOf(lote: CandidateLoteReadModel): LoteWarning[] {
  const warnings: LoteWarning[] = [];

  if (lote.placeKind === "variosLocais" || lote.placeKind === "localizacaoDesconhecida")
    warnings.push(lote.placeKind);

  if (lote.valorCents === null) warnings.push("valorNaoIndicado");

  if (lote.concurso.lotesAlterados) warnings.push("lotesAlterados");

  if (lote.concurso.deadline === null) warnings.push("prazoNaoIndicado");

  return warnings;
}

export function listedLoteOf(
  lote: CandidateLoteReadModel,
  radius: RadiusFilter,
  places: PlaceCatalogue,
  distanceKm?: number | null,
): ListedLote {
  const { categoria, origem } = categoriaOfLote(lote);

  return {
    id: lote.id,
    numero: lote.numero,
    obra: lote.obra,
    categoria,
    categoriaOrigem: origem,
    valorCents: lote.valorCents,
    place:
      lote.placeId === null
        ? NULL_PLACE_NAMES
        : (placeNamesMap(places).get(lote.placeId) ?? NULL_PLACE_NAMES),
    distanceKm: distanceKm === undefined ? radius.distanceKmOf(lote) : distanceKm,
    pointApproximate: lote.pointApproximate,
    warnings: warningsOf(lote),
  };
}
