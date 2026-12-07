import { describe, expect, it } from "vitest";
import type { PlaceNode } from "./loteList.js";
import { containsPlace, isPlaceChecked, prunePlaces, togglePlace } from "./placeSelection.js";

function place(id: string, kind: PlaceNode["kind"], children: PlaceNode[] = []): PlaceNode {
  return { id, kind, name: id, lotes: 0, children, marker: null };
}

// «Todo o país» → distrito 10 (its «Todo o distrito», concelho 1009 with two freguesias) and
// distrito 08 (concelho 0801 with one freguesia).
const tree = place("pais:todo", "todoPais", [
  place("10", "distrito", [
    place("10:todo", "todoDistrito"),
    place("1009", "concelho", [
      place("1009:todo", "todoConcelho"),
      place("100901", "freguesia"),
      place("100902", "freguesia"),
    ]),
  ]),
  place("08", "distrito", [place("0801", "concelho", [place("080101", "freguesia")])]),
]);

describe("the place selection of the location filter", () => {
  it("checks every place below a ticked place, and no other", () => {
    // result verification
    const selection = togglePlace(tree, [], "1009");

    expect(selection).toEqual(["1009"]);
    expect(isPlaceChecked(tree, selection, "100902")).toBe(true);
    expect(isPlaceChecked(tree, selection, "0801")).toBe(false);
  });

  it("chooses the places beside a place when one below a chosen place is unticked", () => {
    // result verification
    const selection = togglePlace(tree, ["1009"], "100901");

    expect(selection.toSorted()).toEqual(["100902", "1009:todo"]);
    expect(isPlaceChecked(tree, selection, "100901")).toBe(false);
    expect(isPlaceChecked(tree, selection, "100902")).toBe(true);
  });

  it("unticks a chosen place", () => {
    // result verification
    expect(togglePlace(tree, ["1009"], "1009")).toEqual([]);
  });

  it("keeps only the highest-level place when a place above the ones chosen is ticked", () => {
    // result verification
    expect(togglePlace(tree, ["100901", "080101"], "1009")).toEqual(["080101", "1009"]);
  });

  it("chooses «Todo o país» alone, covering no distrito under it", () => {
    // result verification
    const selection = togglePlace(tree, [], "pais:todo");

    expect(selection).toEqual(["pais:todo"]);
    expect(isPlaceChecked(tree, selection, "pais:todo")).toBe(true);
    expect(isPlaceChecked(tree, selection, "08")).toBe(false);
    expect(isPlaceChecked(tree, selection, "080101")).toBe(false);
  });

  it("keeps the places chosen below when «Todo o país» is ticked, and unticks a place below it on its own", () => {
    // result verification
    const selection = togglePlace(tree, ["1009"], "pais:todo");

    expect(selection.toSorted()).toEqual(["1009", "pais:todo"]);
    expect(togglePlace(tree, selection, "1009")).toEqual(["pais:todo"]);
  });

  it("ignores a place that is not in the tree", () => {
    // result verification
    expect(togglePlace(tree, ["1009"], "999999")).toEqual(["1009"]);
  });

  it("drops the chosen places that the tree no longer has", () => {
    // result verification
    expect(prunePlaces(tree, ["1009", "999999", "0801"])).toEqual(["1009", "0801"]);
    expect(containsPlace(tree, "999999")).toBe(false);
  });
});
