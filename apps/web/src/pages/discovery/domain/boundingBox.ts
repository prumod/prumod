import type { SearchArea } from "./searchArea.js";

// The mean Earth radius, in km, as in Distance.
const EARTH_RADIUS_KM = 6371.0088;

export type BoundingBox = {
  readonly minLatitude: number;
  readonly maxLatitude: number;
  readonly minLongitude: number;
  readonly maxLongitude: number;
};

/**
 * A box around the search area that holds every point within the radius plus a margin of 1 km. The
 * database narrows by it; RadiusFilter decides every lote that remains, so the box may be loose
 * but must never drop a lote the radius admits.
 */
export function boundingBoxOf(area: SearchArea): BoundingBox {
  const { latitude, longitude } = area.location;
  const angular = (area.radius.km + 1) / EARTH_RADIUS_KM;
  const toDegrees = (radians: number) => (radians * 180) / Math.PI;
  const minLatitude = latitude - toDegrees(angular);
  const maxLatitude = latitude + toDegrees(angular);

  // Near a pole, or when the circle passes over one, every longitude can be inside.
  if (minLatitude <= -90 || maxLatitude >= 90)
    return {
      minLatitude: Math.max(minLatitude, -90),
      maxLatitude: Math.min(maxLatitude, 90),
      minLongitude: -180,
      maxLongitude: 180,
    };

  const longitudes = toDegrees(Math.asin(Math.sin(angular) / Math.cos((latitude * Math.PI) / 180)));

  // The circle crosses the antimeridian: take every longitude rather than split the box.
  if (longitude - longitudes < -180 || longitude + longitudes > 180)
    return { minLatitude, maxLatitude, minLongitude: -180, maxLongitude: 180 };

  return {
    minLatitude,
    maxLatitude,
    minLongitude: longitude - longitudes,
    maxLongitude: longitude + longitudes,
  };
}
