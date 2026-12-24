import polylabel from "polylabel";
import proj4 from "proj4";

export type Ring = [number, number][];

export type Polygon = Ring[];

export type MultiPolygon = Polygon[];

const WKB_POLYGON = 3;
const WKB_MULTIPOLYGON = 6;

const ENVELOPE_BYTES = [0, 32, 48, 48, 64];

export function parseGeoPackageGeometry(blob: Uint8Array): MultiPolygon {
  const bytes = Buffer.from(blob.buffer, blob.byteOffset, blob.byteLength);

  if (bytes.length < 8 || bytes.toString("latin1", 0, 2) !== "GP") {
    throw new Error("Not a GeoPackage geometry blob: the «GP» magic is missing.");
  }

  const flags = bytes.readUInt8(3);
  const envelopeBytes = ENVELOPE_BYTES[(flags >> 1) & 0b111];

  if (envelopeBytes === undefined)
    throw new Error(`Unknown GeoPackage envelope indicator in flags ${flags}.`);

  return new WkbReader(bytes, 8 + envelopeBytes).readPolygonal();
}

class WkbReader {
  private readonly bytes: Buffer;
  private offset: number;
  private littleEndian = true;
  private extraDimensions = 0;

  constructor(bytes: Buffer, offset: number) {
    this.bytes = bytes;
    this.offset = offset;
  }

  readPolygonal(): MultiPolygon {
    const type = this.readHeader();

    if (type === WKB_POLYGON) return [this.readPolygonBody()];

    if (type === WKB_MULTIPOLYGON) {
      const count = this.readUInt32();
      const polygons: MultiPolygon = [];

      for (let index = 0; index < count; index += 1) {
        const partType = this.readHeader();

        if (partType !== WKB_POLYGON)
          throw new Error(`Expected a polygon part, found WKB type ${partType}.`);

        polygons.push(this.readPolygonBody());
      }

      return polygons;
    }

    throw new Error(`Expected a polygon or multipolygon, found WKB type ${type}.`);
  }

  private readHeader(): number {
    this.littleEndian = this.bytes.readUInt8(this.offset) === 1;
    this.offset += 1;

    const raw = this.readUInt32();
    const code = raw & 0x0fffffff;
    const iso = Math.floor(code / 1000);
    const hasZ = iso === 1 || iso === 3 || (raw & 0x80000000) !== 0;
    const hasM = iso === 2 || iso === 3 || (raw & 0x40000000) !== 0;

    this.extraDimensions = (hasZ ? 1 : 0) + (hasM ? 1 : 0);

    return code % 1000;
  }

  private readPolygonBody(): Polygon {
    const ringCount = this.readUInt32();
    const rings: Polygon = [];

    for (let index = 0; index < ringCount; index += 1) {
      const pointCount = this.readUInt32();
      const ring: Ring = [];

      for (let point = 0; point < pointCount; point += 1) {
        ring.push([this.readDouble(), this.readDouble()]);
        this.offset += 8 * this.extraDimensions;
      }

      rings.push(ring);
    }

    return rings;
  }

  private readUInt32(): number {
    const value = this.littleEndian
      ? this.bytes.readUInt32LE(this.offset)
      : this.bytes.readUInt32BE(this.offset);

    this.offset += 4;

    return value;
  }

  private readDouble(): number {
    const value = this.littleEndian
      ? this.bytes.readDoubleLE(this.offset)
      : this.bytes.readDoubleBE(this.offset);

    this.offset += 8;

    return value;
  }
}

function ringArea(ring: Ring): number {
  let twice = 0;

  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x1, y1] = ring[previous] ?? [0, 0];
    const [x2, y2] = ring[index] ?? [0, 0];

    twice += x1 * y2 - x2 * y1;
  }

  return Math.abs(twice) / 2;
}

function polygonArea(polygon: Polygon): number {
  const [outer, ...holes] = polygon;

  return holes.reduce((area, hole) => area - ringArea(hole), ringArea(outer ?? []));
}

const PRECISION_METRES = 1;

export type Anchor = { x: number; y: number; withinMetres: number };

function isWithinReach(polygon: Polygon, anchor: Anchor): boolean {
  return (polygon[0] ?? []).some(
    ([x, y]) => Math.hypot(x - anchor.x, y - anchor.y) <= anchor.withinMetres,
  );
}

export function representativePoint(polygons: MultiPolygon, anchor?: Anchor): [number, number] {
  const near =
    anchor === undefined ? polygons : polygons.filter((part) => isWithinReach(part, anchor));

  const candidates = near.length > 0 ? near : polygons;

  const largest = candidates.reduce<Polygon | undefined>(
    (best, candidate) =>
      best === undefined || polygonArea(candidate) > polygonArea(best) ? candidate : best,
    undefined,
  );

  if (largest === undefined)
    throw new Error("A geometry with no polygon has no representative point.");

  const [x, y] = polylabel(largest, PRECISION_METRES);

  return [x, y];
}

const projections = new Map<number, string>([
  [
    3763,
    "+proj=tmerc +lat_0=39.66825833333333 +lon_0=-8.133108333333334 +k=1 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs",
  ],
  [5014, "+proj=utm +zone=25 +ellps=GRS80 +units=m +no_defs"],
  [5015, "+proj=utm +zone=26 +ellps=GRS80 +units=m +no_defs"],
  [5016, "+proj=utm +zone=28 +ellps=GRS80 +units=m +no_defs"],
]);

export function toWgs84(epsg: number, x: number, y: number): [number, number] {
  const definition = projections.get(epsg);

  if (definition === undefined) throw new Error(`No projection is defined for EPSG:${epsg}.`);

  const [longitude, latitude] = proj4(definition, "EPSG:4326", [x, y]);

  return [longitude ?? Number.NaN, latitude ?? Number.NaN];
}
