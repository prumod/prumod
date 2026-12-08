import type { PlaceCatalogue } from "@prumod/shared/places";
import type { PublicLoteReadModel } from "./candidateLote.readModel.js";
import { Distance } from "./Distance.value.js";
import type { LoteFilter } from "./lote.filter.js";
import type { SearchArea } from "./searchArea.js";

/** The place of a lote, which is all the radius reads of it. */
export type RadiusLote = Pick<
  PublicLoteReadModel,
  "placeKind" | "placeId" | "distritoCode" | "latitude" | "longitude"
>;

/**
 * The company's search radius: the one limit for the lotes the person sees (design #195). A lote
 * with a point is inside when its distance, in whole km, does not pass the radius. «Todo o país»
 * is always inside; «Todo o distrito» is inside when some point of its distrito is. A lote whose
 * place is unknown or several («Vários locais») is never hidden, because the radius cannot judge it.
 */
export class RadiusFilter implements LoteFilter {
  private readonly distritosInside = new Map<string, boolean>();

  constructor(
    private readonly area: SearchArea,
    private readonly places: PlaceCatalogue,
  ) {}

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
      case "freguesiaPorIdentificar":
        return (
          lote.latitude === null ||
          lote.longitude === null ||
          this.admitsPoint({ latitude: lote.latitude, longitude: lote.longitude })
        );
    }
  }

  /**
   * Whether a place of the catalogue is inside the radius, by the same test as a lote on it: a
   * place with a point by its point, a «Todo o distrito» by its distrito, «Todo o país» always, a
   * concelho when any place under it is. An unknown id is not inside.
   */
  admitsPlace(placeId: string): boolean {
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
        // A concelho is inside when any place under it is, as the place tree lists it: a concelho
        // whose own point is outside the radius can still have a freguesia inside.
        return this.places.childrenOf(place.id).some((child) => this.admitsPlace(child.id));
      case "todoConcelho":
      case "freguesia":
      case "freguesiaPorIdentificar": {
        const point = this.places.pointOf(place.id);

        return point !== undefined && this.admitsPoint(point);
      }
    }
  }

  /** The codes of the distritos that a «Todo o distrito» lote makes inside the radius. */
  insideDistritos(): string[] {
    return this.places
      .roots()
      .filter((place) => place.kind === "distrito" && this.distritoIsInside(place.id))
      .map((place) => place.id);
  }

  /** The distance from the company, in whole km, of a lote with a point. */
  distanceKmOf(lote: RadiusLote) {
    if (lote.latitude === null || lote.longitude === null) return null;

    return Distance.rounded(
      Distance.between(this.area.location, {
        latitude: lote.latitude,
        longitude: lote.longitude,
      }),
    );
  }

  /** The distance in whole km of the nearest of these lotes with a point; null when none has one. */
  nearestDistanceKmOf(lotes: readonly RadiusLote[]): number | null {
    const distances = lotes.flatMap((lote) => this.distanceKmOf(lote) ?? []);

    return distances.length === 0 ? null : Math.min(...distances);
  }

  /** Whether a point is inside the radius, by the rule that judges a lote with a point. */
  admitsPoint(point: { latitude: number; longitude: number }): boolean {
    return Distance.rounded(Distance.between(this.area.location, point)) <= this.area.radius;
  }

  private distritoIsInside(distritoCode: string) {
    const known = this.distritosInside.get(distritoCode);

    if (known !== undefined) return known;

    const inside = this.places
      .distritoPoints(distritoCode)
      .some((point) => this.admitsPoint(point));

    this.distritosInside.set(distritoCode, inside);

    return inside;
  }
}
