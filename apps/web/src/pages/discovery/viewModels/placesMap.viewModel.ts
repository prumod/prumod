import type { Point } from "@prumod/shared/places";
import type { PlaceMarker, PlaceNode } from "../../../shared/modules/discovery/discovery.js";
import { projectFromCompany } from "../components/placesMap/projectFromCompany.js";

export const placesMapAttribution = "© DGT, CAOP2025 (CC BY 4.0)";

export type PlaceMarkerViewModel = {
  readonly id: string;
  readonly name: string;
  readonly lotes: number;
  readonly empty: boolean;
  readonly x: number;
  readonly y: number;
  readonly selected: boolean;
  readonly edgeLabel: string | null;
  readonly label: string;
};

export type PlacesMapViewModel = {
  readonly markers: readonly PlaceMarkerViewModel[];
  readonly radiusKm: number;
  readonly attribution: string;
};

export function edgeLabelOf(freguesiasInside: number) {
  const freguesias = freguesiasInside === 1 ? "freguesia" : "freguesias";

  return `ponto do concelho fora do raio; ${freguesiasInside} ${freguesias} dentro`;
}

function lotesTextOf(lotes: number) {
  if (lotes === 0) return "sem lotes";

  return lotes === 1 ? "1 lote" : `${lotes} lotes`;
}

export function markersInDrawingOrder(markers: readonly PlaceMarkerViewModel[]) {
  return markers.toSorted((a, b) => b.lotes - a.lotes);
}

type Concelho = {
  readonly node: PlaceNode;
  readonly marker: PlaceMarker;
  readonly selected: boolean;
};

function concelhosOf(
  node: PlaceNode,
  selectedIds: ReadonlySet<string>,
  ancestorChecked: boolean,
  isRoot: boolean,
): Concelho[] {
  const checked = isRoot ? selectedIds.has(node.id) : ancestorChecked || selectedIds.has(node.id);
  const childAncestorChecked = isRoot ? false : checked;

  const own =
    node.kind === "concelho" && node.marker !== null
      ? [{ node, marker: node.marker, selected: checked }]
      : [];

  return [
    ...own,
    ...node.children.flatMap((child) =>
      concelhosOf(child, selectedIds, childAncestorChecked, false),
    ),
  ];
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
    const selectedIds = new Set(selection);

    const markers = concelhosOf(tree, selectedIds, false, true).map(
      ({ node, marker, selected }): PlaceMarkerViewModel => {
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
          selected,
          edgeLabel,
          label: [`${node.name}: ${lotesTextOf(node.lotes)}`, edgeLabel].filter(Boolean).join("; "),
        };
      },
    );

    return { markers, radiusKm, attribution: placesMapAttribution };
  },
};
