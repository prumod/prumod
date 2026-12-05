import type { Point } from "@prumod/shared/places";
import { ValueObject } from "@prumod/shared/model";

// The mean Earth radius, in km: the sphere that the radius and the distance filter both measure on.
const EARTH_RADIUS_KM = 6371.0088;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * The great-circle distance between two points, by the haversine formula. The list shows it, and
 * the radius compares it, in whole kilometres, rounded half up (30.4 km is 30, 50.5 km is 51).
 */
export class Distance extends ValueObject<{ km: number }> {
  static between(from: Point, to: Point) {
    const latitudes = radians(to.latitude - from.latitude);
    const longitudes = radians(to.longitude - from.longitude);

    const haversine =
      Math.sin(latitudes / 2) ** 2 +
      Math.cos(radians(from.latitude)) *
        Math.cos(radians(to.latitude)) *
        Math.sin(longitudes / 2) ** 2;

    return new Distance({ km: 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(haversine))) });
  }

  get km() {
    return this.props.km;
  }

  /**
   * Whole kilometres, half up. A distance of exactly 50.5 km can come out of the formula as
   * 50.49999999999999, so the rounding first drops the noise below a millimetre.
   */
  rounded() {
    return Math.floor(Math.round(this.props.km * 1e6) / 1e6 + 0.5);
  }
}
