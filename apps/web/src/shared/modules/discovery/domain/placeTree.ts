import type { Place, PlaceCatalogue, PlaceKind } from "@prumod/shared/places";
import type { PlaceNode } from "./loteList.js";
import { RadiusFilter, type PlaceTreeTemplate } from "./RadiusFilter.js";

function hydratePlaceTree(
  template: PlaceTreeTemplate,
  lotesByPlace: ReadonlyMap<string, number>,
): PlaceNode {
  if (template.children.length === 0) {
    return {
      id: template.id,
      kind: template.kind,
      name: template.name,
      lotes: lotesByPlace.get(template.id) ?? 0,
      children: [],
      marker: template.marker,
    };
  }

  const children: PlaceNode[] = [];
  let sum = 0;

  for (const childTemplate of template.children) {
    const child = hydratePlaceTree(childTemplate, lotesByPlace);

    children.push(child);
    sum += child.lotes;
  }

  return {
    id: template.id,
    kind: template.kind,
    name: template.name,
    lotes: template.kind === "todoPais" ? (lotesByPlace.get(template.id) ?? 0) : sum,
    children,
    marker: template.marker,
  };
}

export function placeTreeOf(
  places: PlaceCatalogue,
  radius: Pick<RadiusFilter, "admitsPlace" | "admitsPoint">,
  lotesByPlace: ReadonlyMap<string, number>,
): PlaceNode {
  if (radius instanceof RadiusFilter) {
    return hydratePlaceTree(radius.placeTreeTemplate(), lotesByPlace);
  }

  const [todoPais] = places.roots();

  if (todoPais === undefined) throw new Error("The place catalogue has no «Todo o país».");

  const children = placeChildren(places, radius, lotesByPlace, todoPais);

  return {
    id: todoPais.id,
    kind: todoPais.kind,
    name: todoPais.name,
    lotes: lotesByPlace.get(todoPais.id) ?? 0,
    children,
    marker: null,
  };
}

function placeChildren(
  places: PlaceCatalogue,
  radius: Pick<RadiusFilter, "admitsPlace" | "admitsPoint">,
  lotesByPlace: ReadonlyMap<string, number>,
  parent: Place,
): PlaceNode[] {
  const below =
    parent.kind === "todoPais"
      ? places.roots().filter((place) => place.kind === "distrito")
      : places.childrenOf(parent.id);

  return below.flatMap((place) => {
    const node = nodeOf(places, radius, lotesByPlace, place);

    return node === undefined ? [] : [node];
  });
}

function nodeOf(
  places: PlaceCatalogue,
  radius: Pick<RadiusFilter, "admitsPlace" | "admitsPoint">,
  lotesByPlace: ReadonlyMap<string, number>,
  place: Place,
): PlaceNode | undefined {
  if (place.kind === "distrito") {
    const children = placeChildren(places, radius, lotesByPlace, place);

    if (children.length === 0) return undefined;

    return {
      id: place.id,
      kind: place.kind,
      name: place.name,
      lotes: children.reduce((sum, child) => sum + child.lotes, 0),
      children,
      marker: null,
    };
  }

  if (place.kind === "concelho") {
    const children = placeChildren(places, radius, lotesByPlace, place);
    const point = places.pointOf(place.id);

    if (children.length === 0 || point === undefined) return undefined;

    return {
      id: place.id,
      kind: place.kind,
      name: place.name,
      lotes: children.reduce((sum, child) => sum + child.lotes, 0),
      children,
      marker: {
        latitude: point.latitude,
        longitude: point.longitude,
        pointInsideRadius: radius.admitsPoint(point),
      },
    };
  }

  if (!radius.admitsPlace(place.id)) return undefined;

  return {
    id: place.id,
    kind: place.kind,
    name: place.name,
    lotes: lotesByPlace.get(place.id) ?? 0,
    children: [],
    marker: null,
  };
}

export function placeLabelOf(
  place: { readonly kind: PlaceKind; readonly name: string },
  parent?: { readonly name: string },
): string {
  switch (place.kind) {
    case "todoPais":
      return place.name;
    case "distrito":
      return `distrito de ${place.name}`;
    case "concelho":
      return `concelho de ${place.name}`;
    case "freguesia":
      return `freguesia de ${place.name}`;
    case "todoDistrito":
      return `Todo o distrito de ${parent?.name ?? ""}`;
    case "todoConcelho":
      return `Todo o concelho de ${parent?.name ?? ""}`;
    case "freguesiaPorIdentificar":
      return `Freguesia por identificar de ${parent?.name ?? ""}`;
  }
}

export function placeLabelIn(places: PlaceCatalogue, id: string): string | undefined {
  const place = places.get(id);

  if (place === undefined) return undefined;

  const parent = place.parent === null ? undefined : places.get(place.parent);

  return placeLabelOf(place, parent);
}

export function leafCountOf(concelho: PlaceNode) {
  return {
    withLotes: concelho.children.filter((child) => child.lotes > 0).length,
    leaves: concelho.children.length,
  };
}
