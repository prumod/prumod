import { describe, expect, it } from "vitest";
import { parseGeoPackageGeometry, representativePoint, toWgs84 } from "./geometry.ts";
import type { Polygon } from "./geometry.ts";

type Ring = [number, number][];

function wkbPolygon(rings: Ring[]): Buffer {
  const parts: Buffer[] = [];
  const header = Buffer.alloc(9);

  header.writeUInt8(1, 0);
  header.writeUInt32LE(3, 1);
  header.writeUInt32LE(rings.length, 5);
  parts.push(header);

  for (const ring of rings) {
    const count = Buffer.alloc(4);

    count.writeUInt32LE(ring.length, 0);
    parts.push(count);

    for (const [x, y] of ring) {
      const pair = Buffer.alloc(16);

      pair.writeDoubleLE(x, 0);
      pair.writeDoubleLE(y, 8);
      parts.push(pair);
    }
  }

  return Buffer.concat(parts);
}

function wkbMultiPolygon(polygons: Ring[][]): Buffer {
  const header = Buffer.alloc(9);

  header.writeUInt8(1, 0);
  header.writeUInt32LE(6, 1);
  header.writeUInt32LE(polygons.length, 5);

  return Buffer.concat([header, ...polygons.map(wkbPolygon)]);
}

/** A GeoPackage geometry blob: «GP», version, flags, srs id, optional envelope, then WKB. */
function geoPackageBlob(wkb: Buffer, envelopeBytes: 0 | 32): Buffer {
  const header = Buffer.alloc(8 + envelopeBytes);

  header.write("GP", 0, "latin1");
  header.writeUInt8(0, 2);
  header.writeUInt8(0b1 | (envelopeBytes === 32 ? 0b10 : 0), 3);
  header.writeInt32LE(3763, 4);

  return Buffer.concat([header, wkb]);
}

const square: Ring = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
  [0, 0],
];

describe("reading a GeoPackage geometry", () => {
  it("reads the rings of a multipolygon", () => {
    const hole: Ring = [
      [2, 2],
      [4, 2],
      [4, 4],
      [2, 2],
    ];

    const blob = geoPackageBlob(wkbMultiPolygon([[square, hole], [square]]), 0);

    expect(parseGeoPackageGeometry(blob)).toEqual([[square, hole], [square]]);
  });

  it("skips the envelope that the header may carry", () => {
    const blob = geoPackageBlob(wkbMultiPolygon([[square]]), 32);

    expect(parseGeoPackageGeometry(blob)).toEqual([[square]]);
  });

  it("reads a single polygon as a multipolygon of one", () => {
    expect(parseGeoPackageGeometry(geoPackageBlob(wkbPolygon([square]), 0))).toEqual([[square]]);
  });

  it("refuses a blob that is not a GeoPackage geometry", () => {
    expect(() => parseGeoPackageGeometry(Buffer.from("not a geometry"))).toThrow(/GeoPackage/);
  });

  it("refuses a geometry type that is not a polygon", () => {
    const point = Buffer.alloc(21);

    point.writeUInt8(1, 0);
    point.writeUInt32LE(1, 1);

    expect(() => parseGeoPackageGeometry(geoPackageBlob(point, 0))).toThrow(/polygon/i);
  });
});

function contains(polygon: Polygon, x: number, y: number): boolean {
  let inside = false;

  for (const ring of polygon) {
    for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
      const [xi, yi] = ring[index] ?? [0, 0];
      const [xj, yj] = ring[previous] ?? [0, 0];

      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }

  return inside;
}

describe("the representative point", () => {
  // A «C»: its centroid (about 3.4, 5) falls in the notch, outside the polygon.
  const notchedPlace: Polygon = [
    [
      [0, 0],
      [10, 0],
      [10, 2],
      [2, 2],
      [2, 8],
      [10, 8],
      [10, 10],
      [0, 10],
      [0, 0],
    ],
  ];

  it("lies inside a polygon whose centroid does not", () => {
    const [x, y] = representativePoint([notchedPlace]);

    expect(contains(notchedPlace, x, y)).toBe(true);
  });

  it("lies inside the largest part of a multipolygon", () => {
    const islet: Polygon = [
      [
        [100, 100],
        [101, 100],
        [101, 101],
        [100, 101],
        [100, 100],
      ],
    ];

    const [x, y] = representativePoint([islet, notchedPlace]);

    expect(contains(notchedPlace, x, y)).toBe(true);
  });

  describe("of a place with a part far from where the place is", () => {
    // Like the Ilhas Selvagens, 270 km from the Funchal (Sé) that CAOP2025 counts them in: bigger
    // than the part on Madeira, but not where the freguesia is.
    const remote: Polygon = [
      [
        [1000, 1000],
        [1050, 1000],
        [1050, 1050],
        [1000, 1050],
        [1000, 1000],
      ],
    ];

    const anchor = { x: 5, y: 5, withinMetres: 100 };

    it("takes the largest part by area when it is given no anchor", () => {
      const [x, y] = representativePoint([notchedPlace, remote]);

      expect(contains(remote, x, y)).toBe(true);
    });

    it("takes the largest part within reach of the anchor, even when a part out of reach is larger", () => {
      const [x, y] = representativePoint([notchedPlace, remote], anchor);

      expect(contains(notchedPlace, x, y)).toBe(true);
    });

    it("takes the largest part when no part is within reach of the anchor", () => {
      const [x, y] = representativePoint([notchedPlace, remote], {
        x: 500,
        y: 500,
        withinMetres: 10,
      });

      expect(contains(remote, x, y)).toBe(true);
    });
  });

  it("stays out of a hole", () => {
    const holed: Polygon = [
      square,
      [
        [3, 3],
        [3, 7],
        [7, 7],
        [7, 3],
        [3, 3],
      ],
    ];

    const [x, y] = representativePoint([holed]);

    expect(contains(holed, x, y)).toBe(true);
  });

  it("is the same point each time", () => {
    expect(representativePoint([notchedPlace])).toEqual(representativePoint([notchedPlace]));
  });
});

describe("projecting to WGS84", () => {
  it("projects the origin of Portugal TM06 (EPSG:3763) to 39°40'05.73\"N 8°07'59.19\"W", () => {
    const [longitude, latitude] = toWgs84(3763, 0, 0);

    expect(latitude).toBeCloseTo(39.668258, 5);
    expect(longitude).toBeCloseTo(-8.133108, 5);
  });

  it("projects the central meridian of each Atlantic UTM zone: 25N, 26N and 28N", () => {
    expect(toWgs84(5014, 500_000, 4_000_000)[0]).toBeCloseTo(-33, 6);
    expect(toWgs84(5015, 500_000, 4_000_000)[0]).toBeCloseTo(-27, 6);
    expect(toWgs84(5016, 500_000, 4_000_000)[0]).toBeCloseTo(-15, 6);
  });

  it("refuses a coordinate system it does not know", () => {
    expect(() => toWgs84(4326, 0, 0)).toThrow(/4326/);
  });
});
