import type { SearchArea } from "./searchArea.js";

const EARTH_RADIUS_KM = 6371.0088;

export type BoundingBox = {
  readonly minLatitude: number;
  readonly maxLatitude: number;
  readonly minLongitude: number;
  readonly maxLongitude: number;
};

export function boundingBoxOf(area: SearchArea): BoundingBox {
  const { latitude, longitude } = area.location;
  const angular = (area.radius + 1) / EARTH_RADIUS_KM;
  const toDegrees = (radians: number) => (radians * 180) / Math.PI;
  const minLatitude = latitude - toDegrees(angular);
  const maxLatitude = latitude + toDegrees(angular);

  if (minLatitude <= -90 || maxLatitude >= 90)
    return {
      minLatitude: Math.max(minLatitude, -90),
      maxLatitude: Math.min(maxLatitude, 90),
      minLongitude: -180,
      maxLongitude: 180,
    };

  const longitudes = toDegrees(Math.asin(Math.sin(angular) / Math.cos((latitude * Math.PI) / 180)));

  if (longitude - longitudes < -180 || longitude + longitudes > 180)
    return { minLatitude, maxLatitude, minLongitude: -180, maxLongitude: 180 };

  return {
    minLatitude,
    maxLatitude,
    minLongitude: longitude - longitudes,
    maxLongitude: longitude + longitudes,
  };
}
