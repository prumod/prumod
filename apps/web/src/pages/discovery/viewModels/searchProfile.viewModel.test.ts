import { describe, expect, it } from "vitest";
import { SearchProfileViewModel } from "./searchProfile.viewModel.js";

describe("SearchProfileViewModel", () => {
  it.each([
    [{ subcategorias: 0, categorias: [] }, "sem subcategorias"],
    [{ subcategorias: 1, categorias: ["1"] }, "1 subcategoria na categoria 1.ª"],
    [
      { subcategorias: 5, categorias: ["1", "2", "5"] },
      "5 subcategorias nas categorias 1.ª, 2.ª e 5.ª",
    ],
  ])("writes the alvará %j as «%s»", (alvara, text) => {
    expect(
      SearchProfileViewModel.fromDomain({
        name: "Prumod",
        locationLabel: "Leiria",
        location: { latitude: 39.74362, longitude: -8.80705 },
        radiusKm: 50,
        alvara,
      }).alvara,
    ).toBe(text);
  });
});
