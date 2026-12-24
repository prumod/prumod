import type { Point } from "@prumod/shared/places";
import { EARTH_RADIUS_KM } from "../../../../shared/modules/discovery/discovery.js";

export type MapPoint = { readonly x: number; readonly y: number };

const radians = (degrees: number) => (degrees * Math.PI) / 180;

export function projectFromCompany(company: Point): (point: Point) => MapPoint {
  const latitude0 = radians(company.latitude);
  const longitude0 = radians(company.longitude);

  return (point) => {
    const latitude = radians(point.latitude);
    const longitudes = radians(point.longitude) - longitude0;

    const haversine =
      Math.sin((latitude - latitude0) / 2) ** 2 +
      Math.cos(latitude0) * Math.cos(latitude) * Math.sin(longitudes / 2) ** 2;

    const angular = 2 * Math.asin(Math.min(1, Math.sqrt(haversine)));

    const scale = angular === 0 ? 1 : angular / Math.sin(angular);

    return {
      x: EARTH_RADIUS_KM * scale * Math.cos(latitude) * Math.sin(longitudes),
      y:
        EARTH_RADIUS_KM *
        scale *
        (Math.cos(latitude0) * Math.sin(latitude) -
          Math.sin(latitude0) * Math.cos(latitude) * Math.cos(longitudes)),
    };
  };
}
