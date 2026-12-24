import { quantize } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, quantile, simplify } from "topojson-simplify";

type Simplifiable = Parameters<typeof simplify>[0];

type Quantilable = Parameters<typeof quantile>[0];

export type ConcelhoOutline = {
  readonly code: string;
  readonly distrito: string;
  readonly coordinates: readonly (readonly (readonly (readonly number[])[])[])[];
};

export const RETAINED_POINTS = 0.02;

const QUANTIZATION = 250_000;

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

export function serializeOutline(outline: ReturnType<typeof outlineOf>): string {
  return `${JSON.stringify(outline)}\n`;
}
