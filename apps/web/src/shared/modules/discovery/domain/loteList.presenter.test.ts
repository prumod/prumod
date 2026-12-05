import { describe, expect, it } from "vitest";
import { lisbonDateTime } from "./lisbon.js";
import type { LoteList } from "./loteList.js";
import { formatCount, formatEuros, presentLoteList } from "./loteList.presenter.js";
import { presentSearchProfile } from "./searchProfile.js";

describe("the text of the table", () => {
  it.each([
    [41_200_000, "412 000 €"],
    [41_200_050, "412 000,50 €"],
    [150_000, "1 500 €"],
    [99, "0,99 €"],
    [100_000_000, "1 000 000 €"],
  ])("writes %s cents as «%s»", (cents, text) => {
    // result verification
    expect(formatEuros(cents)).toBe(text);
  });

  it.each([
    [0, "0 lotes"],
    [1, "1 lote"],
    [5, "5 lotes"],
  ])("counts %s lotes as «%s»", (count, text) => {
    // result verification
    expect(formatCount(count)).toBe(text);
  });

  it("shows a deadline on Lisbon's clocks across the daylight-saving change", () => {
    // result verification
    expect(lisbonDateTime(new Date("2026-03-29T00:59:00Z"))).toBe("29/03/2026 00:59");
    expect(lisbonDateTime(new Date("2026-03-29T01:00:00Z"))).toBe("29/03/2026 02:00");
    expect(lisbonDateTime(new Date("2026-12-28T17:00:00Z"))).toBe("28/12/2026 17:00");
  });

  it.each([
    [{ subcategorias: 0, categorias: [] }, "sem subcategorias"],
    [{ subcategorias: 1, categorias: ["1"] }, "1 subcategoria na categoria 1.ª"],
    [
      { subcategorias: 5, categorias: ["1", "2", "5"] },
      "5 subcategorias nas categorias 1.ª, 2.ª e 5.ª",
    ],
  ])("writes the alvará %j as «%s»", (alvara, text) => {
    // result verification
    expect(
      presentSearchProfile({ name: "Prumod", locationLabel: "Leiria", radiusKm: 50, alvara })
        .alvara,
    ).toBe(text);
  });

  it.each([
    [false, "23 km"],
    [true, "≈ 23 km"],
  ])(
    "writes the distance of a lote whose point is approximate %s as «%s»",
    (pointApproximate, text) => {
      // result verification
      const list: LoteList = {
        filters: { distanceKm: 50, placeIds: [] },
        placeTree: {
          id: "pais:todo",
          kind: "todoPais",
          name: "Todo o país",
          lotes: 0,
          children: [],
        },
        count: 1,
        groups: [
          {
            concursoId: "c",
            titulo: "Obra",
            publicationDate: "2026-12-02",
            deadline: null,
            estado: "prazoNaoIndicado",
            lotes: [
              {
                id: "l",
                numero: 1,
                obra: "Obra",
                categoria: "1",
                valorCents: 1,
                place: {
                  distrito: "Leiria",
                  concelho: "Pombal",
                  freguesia: "Freguesia por identificar",
                },
                distanceKm: 23,
                pointApproximate,
                warnings: [],
              },
            ],
          },
        ],
        recolhas: [],
      };

      expect(presentLoteList(list).groups[0]?.lotes[0]?.distancia).toBe(text);
    },
  );
});
