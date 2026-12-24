import type { PlaceCatalogue } from "@prumod/shared/places";
import type { PlaceNode } from "./loteList.js";
import { placeLabelOf } from "./placeTree.js";

export type PlaceCandidate = { readonly id: string; readonly label: string };

export type PlaceResolution =
  | { readonly kind: "found"; readonly id: string }
  | { readonly kind: "ambiguous"; readonly candidates: readonly PlaceCandidate[] }
  | { readonly kind: "outsideRadius" }
  | { readonly kind: "unknown" };

function fold(name: string) {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const freguesiaPrefix =
  /^(?:uniao (?:das|de) freguesias (?:de|do|da|das|dos)|freguesias? (?:de|do|da)) /;

function keysOf(node: PlaceNode, parent: PlaceNode | undefined): string[] {
  const label = fold(placeLabelOf(node, parent));

  switch (node.kind) {
    case "todoPais":
    case "todoDistrito":
    case "todoConcelho":
    case "freguesiaPorIdentificar":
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

  return node.kind === "freguesia" && parent !== undefined
    ? { id: node.id, label: `${label} (${placeLabelOf(parent)})` }
    : { id: node.id, label };
}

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

export function resolvePlace(
  text: string,
  tree: PlaceNode,
  places: PlaceCatalogue,
): PlaceResolution {
  return new PlaceNameIndex(tree, places).resolve(text);
}
