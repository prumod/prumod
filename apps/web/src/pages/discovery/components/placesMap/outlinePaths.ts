import { feature, mesh } from "topojson-client";
import { loadCaop2025Outline } from "@prumod/shared/places/outline";
import type { Point } from "@prumod/shared/places";
import type { MapPoint } from "./projectFromCompany.js";

/** The TopoJSON topology type that topojson-client reads. */
export type OutlineTopology = Parameters<typeof feature>[0];

/** The object type that topojson-client's mesh takes. */
type MeshObject = NonNullable<Parameters<typeof mesh>[1]>;

/** The map's outline as SVG path data, in the map's coordinates. */
export type OutlinePaths = {
  /** Each concelho's outline, by its CAOP code. */
  readonly concelhos: ReadonlyMap<string, string>;
  /** The borders between two distritos: where two concelhos of different distritos meet. */
  readonly distritos: string;
};

/** Positions as GeoJSON stores them: [longitude, latitude]. */
type Line = readonly (readonly number[])[];

/**
 * The simplified CAOP outline that the places import writes, read as a topology. The import's test
 * checks the file's shape, so this is the only place that names it.
 */
export async function loadCaop2025Topology(): Promise<OutlineTopology> {
  const { default: json } = await loadCaop2025Outline();
  const file: unknown = json;

  // SAFETY: the file is the TopoJSON topology that scripts/importCaop.ts writes from the CAOP2025 GeoPackages.
  return file as OutlineTopology;
}

/** SVG path data for one line of positions; a closed line, such as a ring, ends where it starts. */
function linePath(line: Line, project: (point: Point) => MapPoint, closed: boolean) {
  const commands = line.map((position, index) => {
    const [longitude = NaN, latitude = NaN] = position;
    const { x, y } = project({ longitude, latitude });

    // SVG's y grows downwards; the map's y grows northwards.
    return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${(-y).toFixed(2)}`;
  });

  return closed ? `${commands.join(" ")} Z` : commands.join(" ");
}

/** The distrito that the import gives a concelho as a property. */
function distritoOf(geometry: { readonly properties?: object | null }): string | undefined {
  const entry = Object.entries(geometry.properties ?? {}).find(([key]) => key === "distrito");

  // SAFETY: the import sets every concelho's distrito property to a string (scripts/importCaop.ts).
  return entry?.[1] as string | undefined;
}

type Geometry = { readonly type: string; readonly coordinates?: unknown } | null;

/** The polygons of a geometry, each as its rings. Other geometries have no area. */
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

/** The path of a geometry's polygons: each ring of each polygon. */
function areaPath(geometry: Geometry, project: (point: Point) => MapPoint): string {
  return polygonsOf(geometry)
    .map((rings) => rings.map((ring) => linePath(ring, project, true)).join(" "))
    .join(" ");
}

/**
 * The outline of every concelho and the borders between distritos, projected to the map. A
 * concelho's id is its CAOP code. The borders are the concelho borders that separate two distritos,
 * so the coast and the borders inside a distrito are left out.
 */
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
