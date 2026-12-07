import { describe, expect, it } from "vitest";
import { PlaceCatalogue } from "@prumod/shared/places";
import type { PlaceNode } from "../../../shared/modules/discovery/discovery.js";
import { PlacesMapViewModel, edgeLabelOf, markersInDrawingOrder } from "./placesMap.viewModel.js";

const leiria = { latitude: 39.74362, longitude: -8.80705 };

function concelho(
  id: string,
  name: string,
  lotes: number,
  children: PlaceNode[],
  marker: PlaceNode["marker"],
): PlaceNode {
  return { id, kind: "concelho", name, lotes, children, marker };
}

function freguesia(id: string, name: string, lotes: number): PlaceNode {
  return { id, kind: "freguesia", name, lotes, children: [], marker: null };
}

/** «Todo o país» over Leiria's distrito, with Leiria and Pombal and Figueira da Foz's point outside. */
const tree: PlaceNode = {
  id: "pais:todo",
  kind: "todoPais",
  name: "Todo o país",
  lotes: 0,
  marker: null,
  children: [
    {
      id: "10",
      kind: "distrito",
      name: "Leiria",
      lotes: 3,
      marker: null,
      children: [
        {
          id: "10:todo",
          kind: "todoDistrito",
          name: "Todo o distrito",
          lotes: 1,
          children: [],
          marker: null,
        },
        concelho("1009", "Leiria", 2, [freguesia("100901", "Marrazes", 2)], {
          latitude: 39.76205,
          longitude: -8.77453,
          pointInsideRadius: true,
        }),
        concelho("1015", "Pombal", 0, [freguesia("101501", "Pombal", 0)], {
          latitude: 39.9076,
          longitude: -8.63581,
          pointInsideRadius: true,
        }),
      ],
    },
    {
      id: "06",
      kind: "distrito",
      name: "Coimbra",
      lotes: 1,
      marker: null,
      children: [
        concelho("0605", "Figueira da Foz", 1, [freguesia("060501", "Marinha das Ondas", 1)], {
          latitude: 40.20426,
          longitude: -8.8062,
          pointInsideRadius: false,
        }),
      ],
    },
  ],
};

describe("the places map view model", () => {
  it("has one marker per concelho of the tree, in tree order, and none for the other places", () => {
    // result verification
    const map = PlacesMapViewModel.fromDomain({
      tree,
      location: leiria,
      radiusKm: 50,
      selection: [],
    });

    expect(map.markers.map((marker) => marker.id)).toEqual(["1009", "1015", "0605"]);
  });

  it("paints the larger markers first so a smaller one is never covered, and keeps the tree order for ties", () => {
    // result verification
    const map = PlacesMapViewModel.fromDomain({
      tree,
      location: leiria,
      radiusKm: 50,
      selection: [],
    });

    expect(markersInDrawingOrder(map.markers).map((marker) => marker.id)).toEqual([
      "1009",
      "0605",
      "1015",
    ]);
    expect(map.markers.map((marker) => marker.id)).toEqual(["1009", "1015", "0605"]);
  });

  it("gives each marker its lotes, and marks one with no lotes as empty", () => {
    // result verification
    const map = PlacesMapViewModel.fromDomain({
      tree,
      location: leiria,
      radiusKm: 50,
      selection: [],
    });

    expect(map.markers.map((marker) => [marker.lotes, marker.empty])).toEqual([
      [2, false],
      [0, true],
      [1, false],
    ]);
  });

  it("says why a concelho with its point outside the radius is at its edge, in the singular for one freguesia", () => {
    // result verification
    const map = PlacesMapViewModel.fromDomain({
      tree,
      location: leiria,
      radiusKm: 50,
      selection: [],
    });

    const figueira = map.markers.find((marker) => marker.id === "0605");

    expect(figueira?.edgeLabel).toBe("ponto do concelho fora do raio; 1 freguesia dentro");
    expect(figueira?.label).toBe(
      "Figueira da Foz: 1 lote; ponto do concelho fora do raio; 1 freguesia dentro",
    );
    expect(map.markers.find((marker) => marker.id === "1009")?.edgeLabel).toBeNull();
  });

  it("uses the plural for two or more freguesias inside the radius", () => {
    // result verification
    expect(edgeLabelOf(1)).toBe("ponto do concelho fora do raio; 1 freguesia dentro");
    expect(edgeLabelOf(2)).toBe("ponto do concelho fora do raio; 2 freguesias dentro");
    expect(edgeLabelOf(0)).toBe("ponto do concelho fora do raio; 0 freguesias dentro");
  });

  it("marks a concelho selected when it is ticked or a place above it is", () => {
    // result verification
    const byConcelho = PlacesMapViewModel.fromDomain({
      tree,
      location: leiria,
      radiusKm: 50,
      selection: ["1015"],
    });

    const byDistrito = PlacesMapViewModel.fromDomain({
      tree,
      location: leiria,
      radiusKm: 50,
      selection: ["10"],
    });

    expect(byConcelho.markers.map((marker) => marker.selected)).toEqual([false, true, false]);
    expect(byDistrito.markers.map((marker) => marker.selected)).toEqual([true, true, false]);
  });

  it("names the attribution as the places catalogue does", () => {
    // result verification
    const map = PlacesMapViewModel.fromDomain({
      tree,
      location: leiria,
      radiusKm: 50,
      selection: [],
    });

    expect(map.attribution).toBe(PlaceCatalogue.caop2025().attribution.text);
  });
});
