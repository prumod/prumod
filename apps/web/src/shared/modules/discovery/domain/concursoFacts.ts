import { POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import type { ListedLote } from "./loteList.js";

export type ConcursoFacts = {
  readonly count: number;
  readonly totalCents: number | null;
  readonly values: { readonly min: number; readonly max: number } | null;
  readonly distances: { readonly min: number; readonly max: number } | null;
  readonly missingDistance: boolean;
  readonly approximate: boolean;
  readonly exact: boolean;
  readonly categories: CategoriaOfCpv[];
  readonly missingCategory: boolean;
  readonly places: ListedLote["place"][];
  readonly multiplePlaces: boolean;
  readonly obra: string | null;
};

export function concursoFacts(siblings: readonly ListedLote[]): ConcursoFacts {
  const count = siblings.length;

  if (count === 0) {
    return {
      count: 0,
      totalCents: null,
      values: null,
      distances: null,
      missingDistance: false,
      approximate: false,
      exact: false,
      categories: [],
      missingCategory: false,
      places: [],
      multiplePlaces: false,
      obra: null,
    };
  }

  if (count === 1) {
    const only = siblings[0]!;
    const value = only.valorCents;
    const distance = only.distanceKm;
    const missingCategory = only.categoria === POR_CLASSIFICAR;

    return {
      count: 1,
      totalCents: value,
      values: value === null ? null : { min: value, max: value },
      distances: distance === null ? null : { min: distance, max: distance },
      missingDistance: distance === null,
      approximate: distance !== null && only.pointApproximate,
      exact: distance !== null && !only.pointApproximate,
      categories: missingCategory ? [] : [only.categoria],
      missingCategory,
      places: [only.place],
      multiplePlaces: only.warnings.includes("variosLocais"),
      obra: only.obra,
    };
  }

  const lotes = siblings.toSorted((one, other) => one.numero - other.numero);
  let totalCents = 0;
  let valueCount = 0;
  let minValue = Infinity;
  let maxValue = -Infinity;
  let distanceCount = 0;
  let minDistance = Infinity;
  let maxDistance = -Infinity;
  let approximate = false;
  let exact = false;
  let multiplePlaces = false;
  let missingCategory = false;
  const categorySet = new Set<CategoriaOfCpv>();
  const categories: CategoriaOfCpv[] = [];
  const places: ListedLote["place"][] = [];
  const placeSet = new Set<string>();

  for (const lote of lotes) {
    const value = lote.valorCents;

    if (value !== null) {
      totalCents += value;
      valueCount += 1;

      if (value < minValue) minValue = value;

      if (value > maxValue) maxValue = value;
    }

    const distance = lote.distanceKm;

    if (distance !== null) {
      distanceCount += 1;

      if (distance < minDistance) minDistance = distance;

      if (distance > maxDistance) maxDistance = distance;

      if (lote.pointApproximate) approximate = true;
      else exact = true;
    }

    const category = lote.categoria;

    if (!categorySet.has(category)) {
      categorySet.add(category);

      if (category === POR_CLASSIFICAR) missingCategory = true;
      else categories.push(category);
    }

    if (!multiplePlaces && lote.warnings.includes("variosLocais")) multiplePlaces = true;

    const place = lote.place;
    const placeKey = `${place.distrito ?? "\x01"}\x00${place.concelho ?? "\x01"}\x00${place.freguesia ?? "\x01"}`;

    if (!placeSet.has(placeKey)) {
      placeSet.add(placeKey);
      places.push(place);
    }
  }

  return {
    count,
    totalCents: valueCount === count && valueCount > 0 ? totalCents : null,
    values: valueCount === 0 ? null : { min: minValue, max: maxValue },
    distances: distanceCount === 0 ? null : { min: minDistance, max: maxDistance },
    missingDistance: distanceCount !== count,
    approximate,
    exact,
    categories,
    missingCategory,
    places,
    multiplePlaces,
    obra: null,
  };
}
