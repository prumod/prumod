import { quantize } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, quantile, simplify } from "topojson-simplify";

/** The topology type of topojson-simplify's functions, which declare the GeoJSON properties as {}. */
type Simplifiable = Parameters<typeof simplify>[0];

/** The topology type of topojson-simplify's quantile, which declares the properties with GeoJSON's default. */
type Quantilable = Parameters<typeof quantile>[0];

/**
 * A concelho's outline in WGS84: a GeoJSON MultiPolygon, as [longitude, latitude] pairs, outer ring
 * first in each polygon.
 */
export type ConcelhoOutline = {
  readonly code: string;
  /** The distrito code; «RAA» and «RAM» for the autonomous regions, which the tree shows as one node. */
  readonly distrito: string;
  readonly coordinates: readonly (readonly (readonly (readonly number[])[])[])[];
};

/** The share of each border's points that the simplification keeps (Visvalingam). */
export const RETAINED_POINTS = 0.02;

/** Integer steps over each axis: about 1e-4 degrees over the 25 degrees the archipelago spans. */
const QUANTIZATION = 250_000;

/**
 * The concelhos as one TopoJSON topology, with each shared border stored once. Each concelho
 * keeps its code as its id and its distrito as a property, so a map can tint a concelho and draw
 * the borders between distritos. `retained` is the share of points the simplification keeps.
 *
 * The simplification works on absolute coordinates, so the topology is quantized after it.
 */
export function outlineOf(concelhos: readonly ConcelhoOutline[], retained = RETAINED_POINTS) {
  const collection = {
    type: "FeatureCollection" as const,
    features: concelhos.map((concelho) => ({
      type: "Feature" as const,
      id: concelho.code,
      properties: { distrito: concelho.distrito },
      geometry: { type: "MultiPolygon" as const, coordinates: concelho.coordinates },
    })),
  };

  // SAFETY: topojson-simplify declares its functions' topology with the GeoJSON properties as {}, and
  // topojson-server's with GeoJSON's default; neither package reads the properties of the topology.
  const absolute = topology({ concelhos: collection }) as Simplifiable;
  const weighted = presimplify(absolute);
  // SAFETY: the same topology, with the weights of quantile's declared type; see above.
  const minWeight = quantile(weighted as Quantilable, retained);
  const simplified = simplify(weighted, minWeight);
  const bbox = simplified.bbox;

  if (bbox === undefined) throw new Error("The topology has no bbox.");

  const [west, south, east, north] = bbox;

  return quantize(simplified, {
    scale: [(east - west) / (QUANTIZATION - 1), (north - south) / (QUANTIZATION - 1)],
    translate: [west, south],
  });
}

/** The topology as the JSON file the places import writes. */
export function serializeOutline(outline: ReturnType<typeof outlineOf>): string {
  return `${JSON.stringify(outline)}\n`;
}
