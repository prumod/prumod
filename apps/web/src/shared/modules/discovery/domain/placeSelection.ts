import type { PlaceNode } from "./loteList.js";

export function pathTo(root: PlaceNode, id: string): PlaceNode[] | undefined {
  if (root.id === id) return [root];

  for (const child of root.children) {
    const below = pathTo(child, id);

    if (below !== undefined) return [root, ...below];
  }

  return undefined;
}

export function containsPlace(root: PlaceNode, id: string) {
  return pathTo(root, id) !== undefined;
}

export function isPlaceChecked(root: PlaceNode, selection: readonly string[], id: string) {
  const path = pathTo(root, id);

  return (
    path !== undefined &&
    path.some((place, index) => (index > 0 || path.length === 1) && selection.includes(place.id))
  );
}

export function togglePlace(root: PlaceNode, selection: readonly string[], id: string): string[] {
  const path = pathTo(root, id);

  if (path === undefined) return [...selection];

  if (selection.includes(id)) return selection.filter((chosen) => chosen !== id);

  const coveredAt = path.findIndex((place, index) => index > 0 && selection.includes(place.id));

  if (coveredAt === -1) {
    if (path.length === 1) return [...selection, id];

    const notBelow = selection.filter((chosen) => {
      const chosenPath = pathTo(root, chosen);

      return chosenPath === undefined || !chosenPath.some((place) => place.id === id);
    });

    return [...notBelow, id];
  }

  const above = path[coveredAt]!;
  const beside: string[] = [];

  for (let index = coveredAt; index < path.length - 1; index++) {
    const onPath = path[index + 1]!.id;

    for (const child of path[index]!.children) {
      if (child.id !== onPath) beside.push(child.id);
    }
  }

  return [...selection.filter((chosen) => chosen !== above.id), ...beside];
}

export function prunePlaces(root: PlaceNode, selection: readonly string[]) {
  return selection.filter((id) => containsPlace(root, id));
}
