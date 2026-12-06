import { describe, expect, it } from "vitest";
import { Distance, InvalidDistance } from "./Distance.value.js";

const leiria = { latitude: 39.7436, longitude: -8.8071 };

describe("Distance", () => {
  it("measures the great-circle distance between two points of Portugal", () => {
    // result verification: Lisbon to Porto is about 274 km in a straight line
    const lisboa = { latitude: 38.7223, longitude: -9.1393 };
    const porto = { latitude: 41.1579, longitude: -8.6291 };

    expect(Math.abs(Distance.between(lisboa, porto) - 274.3)).toBeLessThan(1);
    expect(Distance.between(leiria, leiria)).toBe(0);
  });

  it.each([
    [30.4, 30],
    [30.5, 31],
    [50.4, 50],
    [50.5, 51],
    [0.4, 0],
    [0.5, 1],
  ])("rounds %s km to %s whole km, half up", (km, expected) => {
    // result verification
    const north = {
      latitude: leiria.latitude + ((km / 6371.0088) * 180) / Math.PI,
      longitude: leiria.longitude,
    };

    expect(Distance.rounded(Distance.between(leiria, north))).toBe(expected);
  });

  it("is the same value when it is the same distance", () => {
    // result verification
    expect(
      Distance.between(leiria, { latitude: 40, longitude: -8 }) ===
        Distance.between(leiria, { latitude: 40, longitude: -8 }),
    ).toBe(true);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses a distance that is not a finite non-negative number: %s",
    (km) => {
      // result verification
      const result = Distance.make.result(km);

      expect(result.isOk).toBe(false);

      if (!result.isOk) {
        expect(result.error).toBeInstanceOf(InvalidDistance);
        expect(result.error._tag).toBe("InvalidDistance");
        expect(result.error.km).toBe(km);
      }
    },
  );
});
