import type { PublicLoteReadModel } from "./candidateLote.readModel.js";
import { Distance } from "./Distance.value.js";

/**
 * What a title search reads: the `limit` concursos that matter most, and of each the `lotesPerConcurso`
 * lotes with a point nearest to `to`, with one lote for every place without a point. The radius and
 * the distritos inside it let the repository rank a concurso inside the radius before one outside.
 */
export type NearestConcursos = {
  readonly to: { readonly latitude: number; readonly longitude: number };
  readonly radiusKm: number;
  /** The codes of the distritos that a «Todo o distrito» lote makes inside the radius. */
  readonly insideDistritos: readonly string[];
  readonly limit: number;
  readonly lotesPerConcurso: number;
};

/** The items by key, in the order that each key first appears. */
export function groupedBy<Item>(items: readonly Item[], keyOf: (item: Item) => string) {
  const groups = new Map<string, Item[]>();

  items.forEach((item) => groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]));

  return groups;
}

/** The distrito that a «Todo o distrito» lote stands for. */
export const distritoOf = (lote: Pick<PublicLoteReadModel, "placeId" | "distritoCode">) =>
  lote.distritoCode ?? lote.placeId?.split(":")[0] ?? "";

/** The distance in km from the search point to a lote with a point; null when it has none. */
export function distanceOf(lote: PublicLoteReadModel, nearest: NearestConcursos): Distance | null {
  return lote.latitude === null || lote.longitude === null
    ? null
    : Distance.between(nearest.to, { latitude: lote.latitude, longitude: lote.longitude });
}

/**
 * Whether the radius admits a lote, as `RadiusFilter` decides it from the radius and the distritos
 * inside it. A search ranks by it, so a concurso inside the radius is never read after one outside.
 */
export function insideTheRadius(lote: PublicLoteReadModel, nearest: NearestConcursos): boolean {
  switch (lote.placeKind) {
    case "todoPais":
    case "variosLocais":
    case "localizacaoDesconhecida":
      return true;
    case "todoDistrito":
      return nearest.insideDistritos.includes(distritoOf(lote));
    case "freguesia":
    case "todoConcelho":
    case "freguesiaPorIdentificar": {
      const km = distanceOf(lote, nearest);

      return km === null || Distance.rounded(km) <= nearest.radiusKm;
    }
  }
}

/** The place of a lote without a point: the lotes of one such place stand for each other. */
const placeWithoutPoint = (lote: PublicLoteReadModel) => `${lote.placeKind}|${distritoOf(lote)}`;

/**
 * The lotes of one concurso that a title search reads: the `lotesPerConcurso` with a point nearest
 * to the search point, and one lote for every place without a point.
 */
export function lotesReadOf(
  lotes: readonly PublicLoteReadModel[],
  nearest: NearestConcursos,
): PublicLoteReadModel[] {
  const withPoint = lotes
    .filter((lote) => distanceOf(lote, nearest) !== null)
    .toSorted(
      (one, other) =>
        (distanceOf(one, nearest) ?? 0) - (distanceOf(other, nearest) ?? 0) ||
        one.id.localeCompare(other.id),
    )
    .slice(0, nearest.lotesPerConcurso);

  const withoutPoint = [
    ...groupedBy(
      lotes.filter((lote) => distanceOf(lote, nearest) === null),
      placeWithoutPoint,
    ).values(),
  ].map((place) => place.toSorted((one, other) => one.id.localeCompare(other.id))[0]!);

  return [...withPoint, ...withoutPoint];
}
