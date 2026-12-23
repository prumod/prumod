import type { PlaceCatalogue } from "@prumod/shared/places";
import type { PublicLoteReadModel } from "./candidateLote.readModel.js";
import { Distance } from "./Distance.value.js";
import type { LoteFilter } from "./lote.filter.js";
import type { SearchArea } from "./searchArea.js";

export type RadiusLote = Pick<
  PublicLoteReadModel,
  "placeKind" | "placeId" | "distritoCode" | "latitude" | "longitude"
>;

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
    return this.places
      .roots()
      .filter((place) => place.kind === "distrito" && this.distritoIsInside(place.id))
      .map((place) => place.id);
  }

  distanceKmOf(lote: RadiusLote) {
    if (lote.latitude === null || lote.longitude === null) return null;

    return Distance.rounded(
      Distance.between(this.area.location, {
        latitude: lote.latitude,
        longitude: lote.longitude,
      }),
    );
  }

  nearestDistanceKmOf(lotes: readonly RadiusLote[]): number | null {
    const distances = lotes.flatMap((lote) => this.distanceKmOf(lote) ?? []);

    return distances.length === 0 ? null : Math.min(...distances);
  }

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
