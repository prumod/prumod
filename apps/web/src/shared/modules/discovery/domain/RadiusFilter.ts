import type { PlaceCatalogue, PlaceKind } from "@prumod/shared/places";
import type { PublicLoteReadModel } from "./candidateLote.readModel.js";
import { roundedDistanceKm } from "./Distance.value.js";
import type { LoteFilter } from "./lote.filter.js";
import type { PlaceMarker } from "./loteList.js";
import type { SearchArea } from "./searchArea.js";

export type RadiusLote = Pick<
  PublicLoteReadModel,
  "placeKind" | "placeId" | "distritoCode" | "latitude" | "longitude"
>;

export type PlaceTreeTemplate = {
  readonly id: string;
  readonly kind: PlaceKind;
  readonly name: string;
  readonly marker: PlaceMarker | null;
  readonly children: readonly PlaceTreeTemplate[];
};

type PlaceDistanceEntry = {
  readonly lat: number;
  readonly lon: number;
  readonly km: number;
};

type RadiusArea = {
  readonly template: PlaceTreeTemplate;
  readonly distritosInside: ReadonlySet<string>;
  readonly cosFromLat: number;
  readonly placeDistances: ReadonlyMap<string, PlaceDistanceEntry>;
  readonly admittedPlaces: ReadonlySet<string>;
};

const MAX_AREA_CACHE_ENTRIES = 64;
const EMPTY_CHILDREN: readonly PlaceTreeTemplate[] = Object.freeze([]);
const areaCache = new WeakMap<PlaceCatalogue, Map<string, RadiusArea>>();

function areaCacheKey(area: SearchArea): string {
  return `${area.location.latitude},${area.location.longitude},${area.radius}`;
}

function readCachedArea(places: PlaceCatalogue, area: SearchArea): RadiusArea | undefined {
  const byKey = areaCache.get(places);

  if (byKey === undefined) return undefined;

  const key = areaCacheKey(area);
  const cached = byKey.get(key);

  if (cached === undefined) return undefined;

  byKey.delete(key);
  byKey.set(key, cached);

  return cached;
}

function buildArea(places: PlaceCatalogue, area: SearchArea): RadiusArea {
  const fromLat = area.location.latitude;
  const fromLon = area.location.longitude;
  const cosFromLat = Math.cos((fromLat * Math.PI) / 180);
  const maxKm = area.radius;
  const distritosInside = new Set<string>();
  const placeDistances = new Map<string, PlaceDistanceEntry>();
  const [todoPais] = places.roots();

  if (todoPais === undefined) throw new Error("The place catalogue has no «Todo o país».");

  const admittedPlaces = new Set<string>([todoPais.id]);
  const distritoNodes: PlaceTreeTemplate[] = [];

  for (const root of places.roots()) {
    if (root.kind !== "distrito") continue;

    let distritoInside = false;

    for (const point of places.distritoPoints(root.id)) {
      if (
        roundedDistanceKm(fromLat, fromLon, cosFromLat, point.latitude, point.longitude) <= maxKm
      ) {
        distritoInside = true;
        break;
      }
    }

    if (distritoInside) {
      distritosInside.add(root.id);
      admittedPlaces.add(root.id);
    }

    const distritoChildren: PlaceTreeTemplate[] = [];

    for (const child of places.childrenOf(root.id)) {
      if (child.kind === "concelho") {
        const concelhoPoint = places.pointOf(child.id);

        if (concelhoPoint === undefined) continue;

        const concelhoDist = roundedDistanceKm(
          fromLat,
          fromLon,
          cosFromLat,
          concelhoPoint.latitude,
          concelhoPoint.longitude,
        );

        const concelhoInside = concelhoDist <= maxKm;

        const concelhoEntry = Object.freeze({
          lat: concelhoPoint.latitude,
          lon: concelhoPoint.longitude,
          km: concelhoDist,
        });

        const concelhoChildren: PlaceTreeTemplate[] = [];

        for (const leaf of places.childrenOf(child.id)) {
          if (leaf.kind === "todoConcelho" || leaf.kind === "freguesiaPorIdentificar") {
            placeDistances.set(leaf.id, concelhoEntry);

            if (concelhoInside) {
              admittedPlaces.add(leaf.id);
              concelhoChildren.push(
                Object.freeze({
                  id: leaf.id,
                  kind: leaf.kind,
                  name: leaf.name,
                  marker: null,
                  children: EMPTY_CHILDREN,
                }),
              );
            }
          } else {
            const leafPoint = places.pointOf(leaf.id);

            if (leafPoint !== undefined) {
              const leafDist = roundedDistanceKm(
                fromLat,
                fromLon,
                cosFromLat,
                leafPoint.latitude,
                leafPoint.longitude,
              );

              placeDistances.set(
                leaf.id,
                Object.freeze({
                  lat: leafPoint.latitude,
                  lon: leafPoint.longitude,
                  km: leafDist,
                }),
              );

              if (leafDist <= maxKm) {
                admittedPlaces.add(leaf.id);
                concelhoChildren.push(
                  Object.freeze({
                    id: leaf.id,
                    kind: leaf.kind,
                    name: leaf.name,
                    marker: null,
                    children: EMPTY_CHILDREN,
                  }),
                );
              }
            }
          }
        }

        if (concelhoChildren.length > 0) {
          admittedPlaces.add(child.id);
          distritoChildren.push(
            Object.freeze({
              id: child.id,
              kind: child.kind,
              name: child.name,
              marker: Object.freeze({
                latitude: concelhoPoint.latitude,
                longitude: concelhoPoint.longitude,
                pointInsideRadius: concelhoInside,
              }),
              children: Object.freeze(concelhoChildren),
            }),
          );
        }
      } else if (child.kind === "todoDistrito" && distritoInside) {
        admittedPlaces.add(child.id);
        distritoChildren.push(
          Object.freeze({
            id: child.id,
            kind: child.kind,
            name: child.name,
            marker: null,
            children: EMPTY_CHILDREN,
          }),
        );
      }
    }

    if (distritoChildren.length > 0) {
      distritoNodes.push(
        Object.freeze({
          id: root.id,
          kind: root.kind,
          name: root.name,
          marker: null,
          children: Object.freeze(distritoChildren),
        }),
      );
    }
  }

  return Object.freeze({
    template: Object.freeze({
      id: todoPais.id,
      kind: todoPais.kind,
      name: todoPais.name,
      marker: null,
      children: Object.freeze(distritoNodes),
    }),
    distritosInside,
    cosFromLat,
    placeDistances,
    admittedPlaces,
  });
}

function getOrBuildArea(places: PlaceCatalogue, area: SearchArea): RadiusArea {
  const cached = readCachedArea(places, area);

  if (cached !== undefined) return cached;

  let byKey = areaCache.get(places);

  if (byKey === undefined) {
    byKey = new Map();
    areaCache.set(places, byKey);
  }

  if (byKey.size >= MAX_AREA_CACHE_ENTRIES) {
    const oldestKey = byKey.keys().next().value;

    if (oldestKey !== undefined) byKey.delete(oldestKey);
  }

  const built = buildArea(places, area);

  byKey.set(areaCacheKey(area), built);

  return built;
}

export class RadiusFilter implements LoteFilter {
  private readonly distritosInside = new Map<string, boolean>();
  private readonly cosFromLat: number;
  private cachedArea: RadiusArea | undefined;

  constructor(
    private readonly area: SearchArea,
    private readonly places: PlaceCatalogue,
  ) {
    this.cachedArea = readCachedArea(places, area);
    this.cosFromLat =
      this.cachedArea?.cosFromLat ?? Math.cos((area.location.latitude * Math.PI) / 180);
  }

  prepareArea(): void {
    this.cachedArea ??= getOrBuildArea(this.places, this.area);
  }

  placeTreeTemplate(): PlaceTreeTemplate {
    this.prepareArea();

    return this.cachedArea!.template;
  }

  admits(lote: RadiusLote) {
    switch (lote.placeKind) {
      case "todoPais":
      case "variosLocais":
      case "localizacaoDesconhecida":
        return true;
      case "todoDistrito":
        return this.distritoIsInside(lote.distritoCode ?? lote.placeId?.split(":")[0] ?? "");
      case "freguesia":
      case "todoConcelho":
      case "freguesiaPorIdentificar": {
        const distance = this.distanceKmOf(lote);

        return distance === null || distance <= this.area.radius;
      }
    }
  }

  admitsWithDistance(lote: RadiusLote, distanceKm: number | null): boolean {
    switch (lote.placeKind) {
      case "todoPais":
      case "variosLocais":
      case "localizacaoDesconhecida":
        return true;
      case "todoDistrito":
        return this.distritoIsInside(lote.distritoCode ?? lote.placeId?.split(":")[0] ?? "");
      case "freguesia":
      case "todoConcelho":
      case "freguesiaPorIdentificar":
        return distanceKm === null || distanceKm <= this.area.radius;
    }
  }

  admitsPlace(placeId: string): boolean {
    if (this.cachedArea !== undefined) return this.cachedArea.admittedPlaces.has(placeId);

    const place = this.places.get(placeId);

    if (place === undefined) return false;

    switch (place.kind) {
      case "todoPais":
        return true;
      case "distrito":
        return this.distritoIsInside(place.id);
      case "todoDistrito":
        return this.distritoIsInside(place.parent ?? "");
      case "concelho":
        return this.places.childrenOf(place.id).some((child) => this.admitsPlace(child.id));
      case "todoConcelho":
      case "freguesia":
      case "freguesiaPorIdentificar": {
        const point = this.places.pointOf(place.id);

        return point !== undefined && this.admitsPoint(point);
      }
    }
  }

  insideDistritos(): string[] {
    if (this.cachedArea !== undefined) {
      return this.places
        .roots()
        .filter(
          (place) => place.kind === "distrito" && this.cachedArea!.distritosInside.has(place.id),
        )
        .map((place) => place.id);
    }

    return this.places
      .roots()
      .filter((place) => place.kind === "distrito" && this.distritoIsInside(place.id))
      .map((place) => place.id);
  }

  distanceKmOf(lote: RadiusLote): number | null {
    const { latitude, longitude } = lote;

    if (latitude === null || longitude === null) return null;

    if (this.cachedArea !== undefined && lote.placeId !== null) {
      const entry = this.cachedArea.placeDistances.get(lote.placeId);

      if (entry !== undefined && entry.lat === latitude && entry.lon === longitude) {
        return entry.km;
      }
    }

    return roundedDistanceKm(
      this.area.location.latitude,
      this.area.location.longitude,
      this.cosFromLat,
      latitude,
      longitude,
    );
  }

  nearestDistanceKmOf(lotes: readonly RadiusLote[]): number | null {
    const distances = lotes.flatMap((lote) => this.distanceKmOf(lote) ?? []);

    return distances.length === 0 ? null : Math.min(...distances);
  }

  admitsPoint(point: { latitude: number; longitude: number }): boolean {
    return (
      roundedDistanceKm(
        this.area.location.latitude,
        this.area.location.longitude,
        this.cosFromLat,
        point.latitude,
        point.longitude,
      ) <= this.area.radius
    );
  }

  private distritoIsInside(distritoCode: string) {
    if (this.cachedArea !== undefined) {
      return this.cachedArea.distritosInside.has(distritoCode);
    }

    const known = this.distritosInside.get(distritoCode);

    if (known !== undefined) return known;

    const inside = this.places
      .distritoPoints(distritoCode)
      .some((point) => this.admitsPoint(point));

    this.distritosInside.set(distritoCode, inside);

    return inside;
  }
}
