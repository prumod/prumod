import type { Point } from "@prumod/shared/places";
import { err, Exception, ok, Value } from "@prumod/shared/model";

export class InvalidDistance extends Exception("InvalidDistance")<{
  message: string;
  km: number;
}> {
  constructor(km: number) {
    super({ km, message: `A distance is a finite number of km, 0 or more: ${km}.` });
  }
}

export const EARTH_RADIUS_KM = 6371.0088;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

export function roundedDistanceKm(
  fromLat: number,
  fromLon: number,
  cosFromLat: number,
  toLat: number,
  toLon: number,
): number {
  const latitudes = radians(toLat - fromLat);
  const longitudes = radians(toLon - fromLon);
  const sinLat = Math.sin(latitudes / 2);
  const sinLon = Math.sin(longitudes / 2);
  const haversine = sinLat * sinLat + cosFromLat * Math.cos(radians(toLat)) * (sinLon * sinLon);
  const km = 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(haversine)));

  return Math.floor(Math.round(km * 1e6) / 1e6 + 0.5);
}

export type Distance = Value<"Distance", number>;

export const Distance = {
  make: Value.make<Distance>()((km: number) =>
    Number.isFinite(km) && km >= 0 ? ok(km) : err(new InvalidDistance(km)),
  ),

  between(from: Point, to: Point): Distance {
    const latitudes = radians(to.latitude - from.latitude);
    const longitudes = radians(to.longitude - from.longitude);

    const haversine =
      Math.sin(latitudes / 2) ** 2 +
      Math.cos(radians(from.latitude)) *
        Math.cos(radians(to.latitude)) *
        Math.sin(longitudes / 2) ** 2;

    return Distance.make(2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(haversine))));
  },

  rounded(distance: Distance) {
    return Math.floor(Math.round(distance * 1e6) / 1e6 + 0.5);
  },
};
