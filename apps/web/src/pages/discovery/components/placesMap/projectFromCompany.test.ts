import { describe, expect, it } from "vitest";
import { Distance } from "../../../../shared/modules/discovery/discovery.js";
import type { Point } from "@prumod/shared/places";
import { projectFromCompany } from "./projectFromCompany.js";

const leiria: Point = { latitude: 39.74362, longitude: -8.80705 };
const pombal: Point = { latitude: 39.9076, longitude: -8.63581 };
const figueiraDaFoz: Point = { latitude: 40.20426, longitude: -8.8062 };

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (radiansValue: number) => (radiansValue * 180) / Math.PI;

/** The point that lies `km` away from `from` on the bearing `bearing` degrees clockwise from north. */
function destination(from: Point, km: number, bearing: number): Point {
  const angular = km / 6371.0088;
  const lat1 = radians(from.latitude);
  const lon1 = radians(from.longitude);
  const theta = radians(bearing);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(theta),
  );

  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );

  return { latitude: degrees(lat2), longitude: degrees(lon2) };
}

describe("projectFromCompany", () => {
  it("puts the company at the origin and every other point at its distance from the company", () => {
    // result verification
    const project = projectFromCompany(leiria);

    expect(project(leiria)).toEqual({ x: 0, y: 0 });

    for (const point of [pombal, figueiraDaFoz]) {
      const { x, y } = project(point);

      expect(Math.hypot(x, y)).toBeCloseTo(Distance.between(leiria, point), 6);
    }
  });

  it("draws a circle of the radius as a true circle around the company", () => {
    // result verification
    const project = projectFromCompany(leiria);
    const radiusKm = 50;

    for (const bearing of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const { x, y } = project(destination(leiria, radiusKm, bearing));

      expect(Math.hypot(x, y)).toBeCloseTo(radiusKm, 6);
    }
  });

  it("has north above the company and east to its right", () => {
    // result verification
    const project = projectFromCompany(leiria);
    const north = project({ latitude: leiria.latitude + 0.5, longitude: leiria.longitude });
    const east = project({ latitude: leiria.latitude, longitude: leiria.longitude + 0.5 });

    // Along a parallel the projection curves, so a point due east is only within 45° of the x axis.
    expect(north.x).toBeCloseTo(0, 9);
    expect(north.y).toBeGreaterThan(0);
    expect(east.x).toBeGreaterThan(0);
    expect(Math.abs(east.y)).toBeLessThan(east.x);
  });
});
