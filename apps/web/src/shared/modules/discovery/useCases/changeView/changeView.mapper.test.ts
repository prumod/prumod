import { describe, expect, it } from "vitest";
import { presentSetFiltersEffect } from "./changeView.mapper.js";

// Typical tests of the words the assistant's steps use: GLOSSARY.md writes «raio de pesquisa»,
// and avoids «raio» alone.

describe("presentSetFiltersEffect", () => {
  it("names the raio de pesquisa when a distance past it is limited", () => {
    // result verification
    expect(presentSetFiltersEffect({ distanceKm: 80 }, 50)).toEqual({
      outcome: "limited",
      effect: "Filtrar lotes (limitado ao raio de pesquisa de 50 km)",
    });
  });
});
