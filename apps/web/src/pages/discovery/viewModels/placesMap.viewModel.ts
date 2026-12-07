import type { Point } from "@prumod/shared/places";
import { isPlaceChecked } from "../../../shared/modules/discovery/discovery.js";
import type { PlaceMarker, PlaceNode } from "../../../shared/modules/discovery/discovery.js";
import { projectFromCompany } from "../components/placesMap/projectFromCompany.js";

/** The credit line of the CAOP the map draws; the places catalogue carries the same text. */
export const placesMapAttribution = "© DGT, CAOP2025 (CC BY 4.0)";

export type PlaceMarkerViewModel = {
  readonly id: string;
  readonly name: string;
  readonly lotes: number;
  /** A concelho with no lote under the current filters: its marker is dashed and shows 0. */
  readonly empty: boolean;
  /** The marker's place, in km from the company, in SVG coordinates (y grows southwards). */
  readonly x: number;
  readonly y: number;
  /** Ticked in the place tree, or under a place that is. */
  readonly selected: boolean;
  /** Set when the concelho's point is outside the radius, with some of its freguesias inside it. */
  readonly edgeLabel: string | null;
  /** The name, lotes and edge label, as a screen reader and a hover give them. */
  readonly label: string;
};

export type PlacesMapViewModel = {
  readonly markers: readonly PlaceMarkerViewModel[];
  readonly radiusKm: number;
  readonly attribution: string;
};

/** The warning of a concelho whose point is outside the radius, with its freguesias inside. */
export function edgeLabelOf(freguesiasInside: number) {
  const freguesias = freguesiasInside === 1 ? "freguesia" : "freguesias";

  return `ponto do concelho fora do raio; ${freguesiasInside} ${freguesias} dentro`;
}

function lotesTextOf(lotes: number) {
  if (lotes === 0) return "sem lotes";

  return lotes === 1 ? "1 lote" : `${lotes} lotes`;
}

/** The markers as the map paints them: larger first, so a smaller one is never covered by a larger one; ties keep the tree order. */
export function markersInDrawingOrder(markers: readonly PlaceMarkerViewModel[]) {
  return markers.toSorted((a, b) => b.lotes - a.lotes);
}

type Concelho = { readonly node: PlaceNode; readonly marker: PlaceMarker };

/** The concelhos of a tree, in tree order: the ones with a marker. */
function concelhosOf(node: PlaceNode): Concelho[] {
  const own =
    node.kind === "concelho" && node.marker !== null ? [{ node, marker: node.marker }] : [];

  return [...own, ...node.children.flatMap(concelhosOf)];
}

export const PlacesMapViewModel = {
  fromDomain({
    tree,
    location,
    radiusKm,
    selection,
  }: {
    readonly tree: PlaceNode;
    readonly location: Point;
    readonly radiusKm: number;
    readonly selection: readonly string[];
  }): PlacesMapViewModel {
    const project = projectFromCompany(location);

    const markers = concelhosOf(tree).map(({ node, marker }): PlaceMarkerViewModel => {
      const point = project(marker);
      const freguesias = node.children.filter((child) => child.kind === "freguesia").length;
      const edgeLabel = marker.pointInsideRadius ? null : edgeLabelOf(freguesias);

      return {
        id: node.id,
        name: node.name,
        lotes: node.lotes,
        empty: node.lotes === 0,
        x: point.x,
        y: -point.y,
        selected: isPlaceChecked(tree, selection, node.id),
        edgeLabel,
        label: [`${node.name}: ${lotesTextOf(node.lotes)}`, edgeLabel].filter(Boolean).join("; "),
      };
    });

    return { markers, radiusKm, attribution: placesMapAttribution };
  },
};
