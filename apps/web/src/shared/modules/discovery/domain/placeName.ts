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
 * Finds the places that names or codes stand for among the places inside the radius, the same tree
 * the page shows (design «Places inside the radius»: the assistant names places from it). The
 * constructor folds every name in the tree once into a map, so each name asked costs one lookup
 * instead of a pass over the tree. A code is taken as it is, before any name. A name matches
 * ignoring case, accents and extra spaces, either alone («Pombal») or as the page labels it
 * («concelho de Pombal», «Todo o concelho de Pombal»). A name that two places inside share is
 * ambiguous. A name or code outside the tree is outside the radius when the catalogue has it; only
 * distritos, concelhos and the names of their special leaves («Todo o concelho de …») are searched outside the tree, because a pass over every freguesia
 * costs more CPU than a Worker request may use.
 */
export class PlaceNameIndex {
  private readonly byId = new Map<string, PlaceNode>();
  private readonly byName = new Map<string, PlaceCandidate[]>();
  private outsideNames: Set<string> | undefined;

  constructor(
    tree: PlaceNode,
    private readonly places: PlaceCatalogue,
  ) {
    const visit = (node: PlaceNode, parent: PlaceNode | undefined) => {
      this.byId.set(node.id, node);

      // A key that a node repeats (a concelho named as its label) still lists the node once.
      for (const key of new Set(keysOf(node, parent))) {
        const candidates = this.byName.get(key) ?? [];

        candidates.push(candidateOf(node, parent));
        this.byName.set(key, candidates);
      }

      for (const child of node.children) visit(child, node);
    };

    visit(tree, undefined);
  }

  resolve(text: string): PlaceResolution {
    const code = this.byId.get(text.trim());

    if (code !== undefined) return { kind: "found", id: code.id };

    const wanted = fold(text);
    const matches = this.byName.get(wanted) ?? [];
    const [only, ...others] = matches;

    if (only !== undefined && others.length === 0) return { kind: "found", id: only.id };

    if (only !== undefined) return { kind: "ambiguous", candidates: matches };

    if (this.places.get(text.trim()) !== undefined || this.outside().has(wanted))
      return { kind: "outsideRadius" };

    return { kind: "unknown" };
  }

  /** The folded names a distrito or a concelho goes by, built when the first name needs them. */
  private outside(): Set<string> {
    if (this.outsideNames !== undefined) return this.outsideNames;

    const names = new Set<string>();

    for (const distrito of this.places.roots()) {
      const folded = fold(distrito.name);

      names.add(folded);
      names.add(`distrito de ${folded}`);
      names.add(`todo o distrito de ${folded}`);

      for (const concelho of this.places.childrenOf(distrito.id)) {
        if (concelho.kind !== "concelho") continue;

        const concelhoName = fold(concelho.name);

        names.add(concelhoName);
        names.add(`concelho de ${concelhoName}`);
        names.add(`todo o concelho de ${concelhoName}`);
        names.add(`freguesia por identificar de ${concelhoName}`);
      }
    }

    this.outsideNames = names;

    return names;
  }
}

/** One name against the tree; several names against one tree go through a `PlaceNameIndex`. */
export function resolvePlace(
  text: string,
  tree: PlaceNode,
  places: PlaceCatalogue,
): PlaceResolution {
  return new PlaceNameIndex(tree, places).resolve(text);
}
