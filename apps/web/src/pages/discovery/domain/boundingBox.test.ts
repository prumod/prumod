import { SearchRadius } from "../../../server/modules/company/company.js";
import { describe, expect, it } from "vitest";
import { boundingBoxOf } from "./boundingBox.js";
import { Distance } from "./distance.valueObject.js";
import type { SearchArea } from "./searchArea.js";

// A small deterministic generator, so a failure repeats.
function sequence(seed: number) {
  let state = seed;

  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;

    return state / 4294967296;
  };
}

describe("boundingBoxOf", () => {
  it.each([
    [{ latitude: 39.7436, longitude: -8.8071 }, 50],
    [{ latitude: 39.7436, longitude: -8.8071 }, 200],
    [{ latitude: 32.65, longitude: -16.9 }, 1],
    [{ latitude: 37.74, longitude: -25.67 }, 200],
    [{ latitude: 85, longitude: 10 }, 200],
  ])("holds every point the radius admits: company %j, radius %s km", (location, km) => {
    // result verification
    const area: SearchArea = { location, radius: SearchRadius.make(km) };
    const box = boundingBoxOf(area);
    const random = sequence(km);

    for (let attempt = 0; attempt < 20_000; attempt += 1) {
      const point = {
        latitude: location.latitude + (random() - 0.5) * 8,
        longitude: location.longitude + (random() - 0.5) * 12,
      };

      if (Distance.between(location, point).rounded() > km) continue;

      expect(point.latitude).toBeGreaterThanOrEqual(box.minLatitude);
      expect(point.latitude).toBeLessThanOrEqual(box.maxLatitude);
      expect(point.longitude).toBeGreaterThanOrEqual(box.minLongitude);
      expect(point.longitude).toBeLessThanOrEqual(box.maxLongitude);
    }
  });
});
