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

// The mean Earth radius, in km: the sphere that the radius, the distance filter and the places map
// all measure on.
export const EARTH_RADIUS_KM = 6371.0088;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * The great-circle distance between two points, in kilometres, by the haversine formula. The list
 * shows it, and the radius compares it, in whole kilometres, rounded half up (30.4 km is 30, 50.5 km
 * is 51).
 */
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

  /**
   * Whole kilometres, half up. A distance of exactly 50.5 km can come out of the formula as
   * 50.49999999999999, so the rounding first drops the noise below a millimetre.
   */
  rounded(distance: Distance) {
    return Math.floor(Math.round(distance * 1e6) / 1e6 + 0.5);
  },
};
