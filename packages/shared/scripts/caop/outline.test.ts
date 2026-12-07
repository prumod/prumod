import { feature, mesh } from "topojson-client";
import { describe, expect, it } from "vitest";
import { outlineOf } from "./outline.ts";
import type { ConcelhoOutline } from "./outline.ts";

type Ring = [number, number][];

/** A unit square with its lower corner at (x, y), as the single polygon of a MultiPolygon. */
function squareAt(code: string, distrito: string, x: number, y: number): ConcelhoOutline {
  const ring: Ring = [
    [x, y],
    [x + 1, y],
    [x + 1, y + 1],
    [x, y + 1],
    [x, y],
  ];

  return { code, distrito, coordinates: [[ring]] };
}

/** The concelhos of an outline, decoded back to GeoJSON features, in the order they were built. */
function decodedFeatures(outline: ReturnType<typeof outlineOf>) {
  const decoded = feature(outline, outline.objects["concelhos"]!);

  return decoded.type === "FeatureCollection" ? decoded.features : [];
}

/** The first ring of the first polygon of a decoded concelho. */
function outerRingOf(index: number, outline: ReturnType<typeof outlineOf>): Ring {
  const geometry = decodedFeatures(outline)[index]?.geometry;

  // SAFETY: every concelho of the outline is a MultiPolygon, which the import writes.
  const multiPolygon = geometry as { coordinates: Ring[][] } | undefined;

  return multiPolygon?.coordinates[0]?.[0] ?? [];
}

describe("the CAOP outline topology", () => {
  it("draws the border between two distritos, and no border inside one distrito", () => {
    // result verification
    const west = squareAt("0101", "01", 0, 0);
    const east = squareAt("0201", "02", 1, 0);
    const north = squareAt("0102", "01", 0, 1);
    const outline = outlineOf([west, east, north], 1);

    const border = mesh(outline, outline.objects["concelhos"]!, (a, b) => {
      // SAFETY: each concelho carries its distrito as a property, which the import sets.
      const distritoOf = (geometry: object) => (geometry as { properties: { distrito: string } });

      return distritoOf(a).properties.distrito !== distritoOf(b).properties.distrito;
    });

    // Every point of the distrito border lies on the line x = 1: the shared edge with the east
    // distrito. The edge that the two concelhos of distrito 01 share, and the outer edges, are not
    // in it.
    const points = border.coordinates.flat();

    expect(points.length).toBeGreaterThan(0);
    expect(points.every((point) => Math.abs((point[0] ?? NaN) - 1) < 1e-4)).toBe(true);
  });

  it("keeps each coordinate to about 1e-4 degrees, with each concelho's code and distrito", () => {
    // result verification
    const concelho: ConcelhoOutline = {
      code: "1009",
      distrito: "10",
      coordinates: [
        [
          [
            [-8.8061, 39.7645],
            [-8.7, 39.7],
            [-8.6, 39.8],
            [-8.8061, 39.7645],
          ],
        ],
      ],
    };

    const outline = outlineOf([concelho], 1);
    const [decoded] = decodedFeatures(outline);

    expect(decoded?.id).toBe("1009");
    expect(decoded?.properties).toEqual({ distrito: "10" });

    const ring = outerRingOf(0, outline);
    const [original] = concelho.coordinates[0]!;

    original!.forEach(([longitude = NaN, latitude = NaN], index) => {
      expect(Math.abs((ring[index]?.[0] ?? NaN) - longitude)).toBeLessThan(1e-4);
      expect(Math.abs((ring[index]?.[1] ?? NaN) - latitude)).toBeLessThan(1e-4);
    });
  });

  it("drops a vertex on a straight edge and keeps the corners", () => {
    // result verification
    const straight: ConcelhoOutline = {
      code: "0101",
      distrito: "01",
      coordinates: [
        [
          [
            [0, 0],
            [0.5, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            [0, 0],
          ],
        ],
      ],
    };

    const outline = outlineOf([straight], 0.5);
    const ring = outerRingOf(0, outline);

    expect(ring.length).toBe(5);
    expect(ring.map(([x, y]) => [Math.round(x), Math.round(y)])).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ]);
  });
});
