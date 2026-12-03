import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import { resolvePlace } from "./placeName.js";
import { placeTreeOf } from "./placeTree.js";
import { RadiusFilter } from "./radius.filter.js";

// Typical tests of the spellings a name may take; the scenarios in
// features/discovery/filter-by-places.feature cover the searchLotes action that uses it.
const places = PlaceCatalogue.caop2025();
const leiria = { location: { latitude: 39.7436, longitude: -8.8071 }, radius: { km: 50 } };
const tree = placeTreeOf(places, new RadiusFilter(leiria, places), new Map());

describe("resolvePlace", () => {
  it.each([
    ["União das freguesias de Marrazes e Barosa", "100934"],
    ["freguesia de Marrazes e Barosa", "100934"],
    ["  MARRAZES   e barosa ", "100934"],
    ["concelho de Alvaiazere", "1002"],
    ["Todo o país", "pais:todo"],
    ["Freguesia por identificar de Pombal", "1015:porIdentificar"],
    ["1015", "1015"],
  ])("finds %j inside the radius", (name, id) => {
    // result verification
    expect(resolvePlace(name, tree, places)).toEqual({ kind: "found", id });
  });

  it("lists every place inside the radius that a shared name stands for", () => {
    // result verification
    expect(resolvePlace("Leiria", tree, places)).toEqual({
      kind: "ambiguous",
      candidates: [
        { id: "10", label: "distrito de Leiria" },
        { id: "1009", label: "concelho de Leiria" },
      ],
    });
  });

  it.each(["Lisboa", "concelho de Faro", "1106"])("finds %j outside the radius", (name) => {
    // result verification
    expect(resolvePlace(name, tree, places)).toEqual({ kind: "outsideRadius" });
  });

  it.each(["Atlântida", "9999", "Todo o concelho"])("does not know %j", (name) => {
    // result verification
    expect(resolvePlace(name, tree, places)).toEqual({ kind: "unknown" });
  });
});
