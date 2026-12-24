import type { PublicLoteReadModel } from "./candidateLote.readModel.js";
import { Distance } from "./Distance.value.js";

export type NearestConcursos = {
  readonly to: { readonly latitude: number; readonly longitude: number };
  readonly radiusKm: number;
  readonly insideDistritos: readonly string[];
  readonly limit: number;
  readonly lotesPerConcurso: number;
};

export function groupedBy<Item>(items: readonly Item[], keyOf: (item: Item) => string) {
  const groups = new Map<string, Item[]>();

  items.forEach((item) => groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]));

  return groups;
}

export const distritoOf = (lote: Pick<PublicLoteReadModel, "placeId" | "distritoCode">) =>
  lote.distritoCode ?? lote.placeId?.split(":")[0] ?? "";

export function distanceOf(lote: PublicLoteReadModel, nearest: NearestConcursos): Distance | null {
  return lote.latitude === null || lote.longitude === null
    ? null
    : Distance.between(nearest.to, { latitude: lote.latitude, longitude: lote.longitude });
}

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

const placeWithoutPoint = (lote: PublicLoteReadModel) => `${lote.placeKind}|${distritoOf(lote)}`;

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
