import { concursoFacts } from "../../../shared/modules/discovery/discovery.js";
import { describe, expect, it } from "vitest";
import type { LoteList } from "../../../shared/modules/discovery/discovery.js";
import { LoteTableViewModel } from "./loteTable.viewModel.js";

describe("the text of the table", () => {
  it.each([
    [false, "23 km"],
    [true, "≈ 23 km"],
  ])(
    "writes the distance of a lote whose point is approximate %s as «%s»",
    (pointApproximate, text) => {
      // result verification
      const list: LoteList = {
        filters: {
          distanceKm: 50,
          valorApplied: false,
          entidadeIds: [],
          categorias: [],
          placeIds: [],
        },
        placeTree: {
          id: "pais:todo",
          kind: "todoPais",
          name: "Todo o país",
          lotes: 0,
          children: [],
          marker: null,
        },
        entidadeOptions: [],
        categoriaOptions: ["porClassificar"],
        count: 1,
        groups: [
          {
            concursoId: "c",
            facts: concursoFacts([]),
            titulo: "Obra",
            publicationDate: "2026-12-02",
            deadline: null,
            estado: "prazoNaoIndicado",
            alterado: false,
            lotes: [
              {
                id: "l",
                numero: 1,
                obra: "Obra",
                categoria: "1",
                categoriaOrigem: "cpv",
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

      expect(LoteTableViewModel.fromDomain(list).groups[0]?.lotes[0]?.distancia).toBe(text);
    },
  );

  it("marks a group «Alterado» only when its concurso has more than one anúncio", () => {
    // result verification
    const group = {
      concursoId: "c",
      facts: concursoFacts([]),
      titulo: "Obra",
      publicationDate: "2026-12-02",
      deadline: null,
      estado: "prazoNaoIndicado",
      lotes: [],
    } as const;

    const list = {
      filters: {
        distanceKm: 50,
        valorApplied: false,
        entidadeIds: [],
        categorias: [],
        placeIds: [],
      },
      placeTree: {
        id: "pais:todo",
        kind: "todoPais",
        name: "Todo o país",
        lotes: 0,
        marker: null,
        children: [],
      },
      entidadeOptions: [],
      categoriaOptions: ["porClassificar"],
      count: 0,
      groups: [
        { ...group, alterado: true },
        { ...group, concursoId: "d", alterado: false },
      ],
      recolhas: [],
    } satisfies LoteList;

    expect(LoteTableViewModel.fromDomain(list).groups.map((each) => each.alterado)).toEqual([
      true,
      false,
    ]);
  });
});
