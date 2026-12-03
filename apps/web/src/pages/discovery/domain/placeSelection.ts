import type { PlaceNode } from "./loteList.js";

// The place selection is what the person ticks in the tree, before «Filtrar por estes locais». It
// holds the highest-level places ticked, so a place ticked through a place above it is not listed.

/** The places from the root down to the one with this id, the id last; undefined when not in the tree. */
export function pathTo(root: PlaceNode, id: string): PlaceNode[] | undefined {
  if (root.id === id) return [root];

  for (const child of root.children) {
    const below = pathTo(child, id);

    if (below !== undefined) return [root, ...below];
  }

  return undefined;
}

/** Whether the tree has a place with this id. */
export function containsPlace(root: PlaceNode, id: string) {
  return pathTo(root, id) !== undefined;
}

/**
 * A place is checked when it, or a place above it, is in the selection. The root, «Todo o país», is
 * a leaf of its own: the place filter includes it only for the lotes on it, so it covers no place below.
 */
export function isPlaceChecked(root: PlaceNode, selection: readonly string[], id: string) {
  const path = pathTo(root, id);

  return (
    path !== undefined &&
    path.some((place, index) => (index > 0 || path.length === 1) && selection.includes(place.id))
  );
}

/**
 * The selection after a tick on one place. Ticking a place adds it, and it covers every place
 * below it. Unticking a place it is checked through a place above removes that place and ticks
 * the other places beside the path to it, so only that one place stays unticked.
 */
export function togglePlace(root: PlaceNode, selection: readonly string[], id: string): string[] {
  const path = pathTo(root, id);

  if (path === undefined) return [...selection];

  if (selection.includes(id)) return selection.filter((chosen) => chosen !== id);

  // The root covers no place below it, so a place under it is covered only by a place below the root.
  const coveredAt = path.findIndex((place, index) => index > 0 && selection.includes(place.id));

  if (coveredAt === -1) {
    // Ticking the root adds only the root: the places below stay as they are.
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

/** The selection without the places the tree no longer has, such as a place left outside the radius. */
export function prunePlaces(root: PlaceNode, selection: readonly string[]) {
  return selection.filter((id) => containsPlace(root, id));
}
