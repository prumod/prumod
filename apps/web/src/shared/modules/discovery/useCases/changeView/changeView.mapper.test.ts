import { describe, expect, it } from "vitest";
import { presentSetFiltersEffect } from "./changeView.mapper.js";

describe("presentSetFiltersEffect", () => {
  it("names the raio de pesquisa when a distance past it is limited", () => {
    expect(presentSetFiltersEffect({ distanceKm: 80 }, 50)).toEqual({
      outcome: "limited",
      effect: "Filtrar lotes (limitado ao raio de pesquisa de 50 km)",
    });
  });
});
