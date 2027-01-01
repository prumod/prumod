import { feature, mesh } from "topojson-client";
import { loadCaop2025Outline } from "@prumod/shared/places/outline";
import type { Point } from "@prumod/shared/places";
import type { MapPoint } from "./projectFromCompany.js";
import { projectFromCompany } from "./projectFromCompany.js";

export type OutlineTopology = Parameters<typeof feature>[0];

type MeshObject = NonNullable<Parameters<typeof mesh>[1]>;

export type OutlinePaths = {
  readonly concelhos: ReadonlyMap<string, string>;
  readonly distritos: string;
};

type Line = readonly (readonly number[])[];

export async function loadCaop2025Topology(): Promise<OutlineTopology> {
  topologyPromise ??= loadCaop2025Outline().then(({ default: json }) => {
    const file: unknown = json;

    // SAFETY: the file is the TopoJSON topology that scripts/importCaop.ts writes from the CAOP2025 GeoPackages.
    return file as OutlineTopology;
  });

  return topologyPromise;
}

let topologyPromise: Promise<OutlineTopology> | undefined;

const MAX_CACHED_OUTLINES = 4;
const cachedOutlines = new WeakMap<OutlineTopology, Map<string, OutlinePaths>>();

export function outlinePathsForCompany(topology: OutlineTopology, company: Point): OutlinePaths {
  const key = `${company.latitude},${company.longitude}`;
  const outlines = cachedOutlines.get(topology) ?? new Map<string, OutlinePaths>();
  const cached = outlines.get(key);

  if (cached !== undefined) return cached;

  const paths = outlinePathsOf(topology, projectFromCompany(company));
  outlines.set(key, paths);

  if (outlines.size > MAX_CACHED_OUTLINES) {
    const oldest = outlines.keys().next().value;

    if (oldest !== undefined) outlines.delete(oldest);
  }

  cachedOutlines.set(topology, outlines);

  return paths;
}

function linePath(line: Line, project: (point: Point) => MapPoint, closed: boolean) {
  const commands = line.map((position, index) => {
    const [longitude = NaN, latitude = NaN] = position;
    const { x, y } = project({ longitude, latitude });

    return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${(-y).toFixed(2)}`;
  });

  return closed ? `${commands.join(" ")} Z` : commands.join(" ");
}

function distritoOf(geometry: { readonly properties?: object | null }): string | undefined {
  const entry = Object.entries(geometry.properties ?? {}).find(([key]) => key === "distrito");

  // SAFETY: the import sets every concelho's distrito property to a string (scripts/importCaop.ts).
  return entry?.[1] as string | undefined;
}

type Geometry = { readonly type: string; readonly coordinates?: unknown } | null;

function polygonsOf(geometry: Geometry): readonly (readonly Line[])[] {
  switch (geometry?.type) {
    case "MultiPolygon":
      // SAFETY: GeoJSON gives a MultiPolygon as its polygons of rings.
      return geometry.coordinates as readonly (readonly Line[])[];
    case "Polygon":
      // SAFETY: GeoJSON gives a Polygon as its rings.
      return [geometry.coordinates as readonly Line[]];
    default:
      return [];
  }
}

function areaPath(geometry: Geometry, project: (point: Point) => MapPoint): string {
  return polygonsOf(geometry)
    .map((rings) => rings.map((ring) => linePath(ring, project, true)).join(" "))
    .join(" ");
}

export function outlinePathsOf(
  topology: OutlineTopology,
  project: (point: Point) => MapPoint,
): OutlinePaths {
  const object = topology.objects["concelhos"];

  if (object === undefined) throw new Error("The outline has no concelhos.");

  const collection = feature(topology, object);

  if (collection.type !== "FeatureCollection")
    throw new Error("The concelhos are not a collection.");

  const concelhos = new Map(
    collection.features.map(
      (concelho) => [String(concelho.id), areaPath(concelho.geometry, project)] as const,
    ),
  );

  // SAFETY: mesh declares the object with the GeoJSON properties as {}; it reads the geometry and the
  // distrito that the filter reads, which both declarations give the same way.
  const borders = mesh(topology, object as MeshObject, (a, b) => distritoOf(a) !== distritoOf(b));

  const distritos = borders.coordinates.map((line) => linePath(line, project, false)).join(" ");

  return { concelhos, distritos };
}
