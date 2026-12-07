import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import { PlaceNameIndex, resolvePlace } from "./placeName.js";
import { placeTreeOf } from "./placeTree.js";
import { RadiusFilter } from "./RadiusFilter.js";

// Typical tests of the spellings a name may take; the scenarios in
// features/discovery/filter-by-places.feature cover the searchLotes action that uses it.
const places = PlaceCatalogue.caop2025();

const leiria = {
  location: { latitude: 39.7436, longitude: -8.8071 },
  radius: 50,
};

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

  it.each([
    "Lisboa",
    "concelho de Faro",
    "1106",
    "Todo o distrito de Faro",
    "Todo o concelho de Coimbra",
    "freguesia por identificar de Coimbra",
  ])("finds %j outside the radius", (name) => {
    // result verification
    expect(resolvePlace(name, tree, places)).toEqual({ kind: "outsideRadius" });
  });

  it.each(["Atlântida", "9999", "Todo o concelho"])("does not know %j", (name) => {
    // result verification
    expect(resolvePlace(name, tree, places)).toEqual({ kind: "unknown" });
  });
});

describe("PlaceNameIndex", () => {
  const index = new PlaceNameIndex(tree, places);

  it("answers several names from one index as resolvePlace answers each alone", () => {
    const names = [
      "Marrazes e Barosa",
      "Leiria",
      "Lisboa",
      "Atlântida",
      "1015",
      "concelho de Faro",
    ];

    // result verification
    expect(names.map((name) => index.resolve(name))).toEqual(
      names.map((name) => resolvePlace(name, tree, places)),
    );
  });

  it("takes a code as it is, before any name", () => {
    // result verification
    expect(index.resolve(" 10 ")).toEqual({ kind: "found", id: "10" });
  });

  it("keeps the order of an ambiguous name's candidates across repeated questions", () => {
    // result verification
    expect(index.resolve("leiria")).toEqual(index.resolve("LEIRIA"));
    expect(index.resolve("Leiria")).toEqual({
      kind: "ambiguous",
      candidates: [
        { id: "10", label: "distrito de Leiria" },
        { id: "1009", label: "concelho de Leiria" },
      ],
    });
  });
});
