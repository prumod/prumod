import { POR_CLASSIFICAR } from "@prumod/shared/categorias";
import type { ListedLote } from "./loteList.js";

function range(values: number[]) {
  return values.length === 0 ? null : { min: Math.min(...values), max: Math.max(...values) };
}

// Include the parents in the identity: freguesias in different concelhos can share a name.
function distinctPlaces(lotes: readonly ListedLote[]) {
  return [...new Map(lotes.map(({ place }) => [JSON.stringify(place), place])).values()];
}

/**
 * All siblings, before the search filters. An obra description alone cannot identify a shared obra.
 * The categorias and places come in the order of the lotes' numbers, whatever order the siblings
 * arrive in: the database returns them in no fixed order.
 */
export function concursoFacts(siblings: readonly ListedLote[]) {
  const lotes = siblings.toSorted((one, other) => one.numero - other.numero);
  const values = lotes.flatMap((lote) => (lote.valorCents === null ? [] : [lote.valorCents]));
  const distances = lotes.filter((lote) => lote.distanceKm !== null);
  const categories = [...new Set(lotes.map((lote) => lote.categoria))];

  return {
    count: lotes.length,
    totalCents:
      values.length === lotes.length && values.length > 0
        ? values.reduce((a, b) => a + b, 0)
        : null,
    values: range(values),
    distances: range(distances.flatMap((lote) => lote.distanceKm ?? [])),
    missingDistance: distances.length !== lotes.length,
    approximate: distances.some((lote) => lote.pointApproximate),
    exact: distances.some((lote) => !lote.pointApproximate),
    categories: categories.filter((category) => category !== POR_CLASSIFICAR),
    missingCategory: categories.includes(POR_CLASSIFICAR),
    places: distinctPlaces(lotes),
    multiplePlaces: lotes.some((lote) => lote.warnings.includes("variosLocais")),
    obra: lotes.length === 1 ? lotes[0].obra : null,
  };
}
