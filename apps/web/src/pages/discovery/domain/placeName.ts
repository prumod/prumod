import type { PlaceCatalogue } from "@prumod/shared/places";
import type { PlaceNode } from "./loteList.js";
import { placeLabelOf } from "./placeTree.js";

/** A place the assistant may filter by: its id and the name a person reads, with its concelho. */
export type PlaceCandidate = { readonly id: string; readonly label: string };

export type PlaceResolution =
  | { readonly kind: "found"; readonly id: string }
  | { readonly kind: "ambiguous"; readonly candidates: readonly PlaceCandidate[] }
  | { readonly kind: "outsideRadius" }
  | { readonly kind: "unknown" };

/** Lowercase, without accents, with single spaces, as the place catalogue compares names. */
function fold(name: string) {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

// «União das freguesias de», «Freguesia de» and their variants, as CAOP2025 writes them.
const freguesiaPrefix =
  /^(?:uniao (?:das|de) freguesias (?:de|do|da|das|dos)|freguesias? (?:de|do|da)) /;

/** The folded forms under which a person can name this place. */
function keysOf(node: PlaceNode, parent: PlaceNode | undefined): string[] {
  const label = fold(placeLabelOf(node, parent));

  switch (node.kind) {
    case "todoPais":
    case "todoDistrito":
    case "todoConcelho":
    case "freguesiaPorIdentificar":
      // A special leaf's own name («Todo o concelho») repeats under every concelho.
      return [label];
    case "distrito":
    case "concelho":
      return [fold(node.name), label];
    case "freguesia": {
      const bare = fold(node.name).replace(freguesiaPrefix, "");

      return [fold(node.name), bare, `freguesia de ${bare}`];
    }
  }
}

function candidateOf(node: PlaceNode, parent: PlaceNode | undefined): PlaceCandidate {
  const label = placeLabelOf(node, parent);

  // Two freguesias of different concelhos can share a name.
  return node.kind === "freguesia" && parent !== undefined
    ? { id: node.id, label: `${label} (${placeLabelOf(parent)})` }
    : { id: node.id, label };
}

/**
 * Finds the place that a name or a code stands for among the places inside the radius, the same
 * tree the page shows (design «Places inside the radius»: the assistant names places from it).
 * A code is taken as it is. A name matches ignoring case, accents and extra spaces, either alone
 * («Pombal») or as the page labels it («concelho de Pombal», «Todo o concelho de Pombal»). A name
 * that two places inside share is ambiguous. A name or code outside the tree is outside the
 * radius when the catalogue has it; only distritos and concelhos are searched outside the tree,
 * because a pass over every freguesia costs more CPU than a Worker request may use.
 */
export function resolvePlace(
  text: string,
  tree: PlaceNode,
  places: PlaceCatalogue,
): PlaceResolution {
  const wanted = fold(text);
  const matches: PlaceCandidate[] = [];
  let byId: PlaceNode | undefined;

  const visit = (node: PlaceNode, parent: PlaceNode | undefined) => {
    if (node.id === text.trim()) byId = node;

    if (keysOf(node, parent).includes(wanted)) matches.push(candidateOf(node, parent));

    for (const child of node.children) visit(child, node);
  };

  visit(tree, undefined);

  if (byId !== undefined) return { kind: "found", id: byId.id };

  const [only, ...others] = matches;

  if (only !== undefined && others.length === 0) return { kind: "found", id: only.id };

  if (only !== undefined) return { kind: "ambiguous", candidates: matches };

  if (places.get(text.trim()) !== undefined) return { kind: "outsideRadius" };

  for (const distrito of places.roots()) {
    if (fold(distrito.name) === wanted || `distrito de ${fold(distrito.name)}` === wanted)
      return { kind: "outsideRadius" };

    for (const concelho of places.childrenOf(distrito.id))
      if (
        concelho.kind === "concelho" &&
        (fold(concelho.name) === wanted || `concelho de ${fold(concelho.name)}` === wanted)
      )
        return { kind: "outsideRadius" };
  }

  return { kind: "unknown" };
}
