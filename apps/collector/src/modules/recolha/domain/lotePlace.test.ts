import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import { placeLote } from "./lotePlace";

// Typical tests: section 9 as real anúncios print it (apps/collector/tests/fixtures), placed in
// the CAOP2025 tree (PRD rules 11 and 15, design #196).

const places = PlaceCatalogue.caop2025();

describe("placeLote", () => {
  it("places a «União das Freguesias» at its CAOP freguesia and point", () => {
    const place = placeLote(
      [
        {
          distrito: "Aveiro",
          concelho: "Oliveira de Azemeis",
          freguesia:
            "União das Freguesias de Oliveira de Azeméis, Santiago de Riba-Ul, Ul, Macinhata da Seixa e Madail",
        },
      ],
      places,
    );

    expect(place).toMatchObject({
      kind: "freguesia",
      placeId: "011321",
      distritoCode: "01",
      concelhoCode: "0113",
      freguesiaCode: "011321",
      point: places.pointOf("011321"),
      pointApproximate: false,
    });
  });

  it("places «Freguesia de X - Lisboa» at the Lisboa freguesia X", () => {
    const place = placeLote(
      [
        {
          distrito: "Lisboa",
          concelho: "Lisboa",
          freguesia: "Freguesia de Santa Maria Maior - Lisboa",
        },
      ],
      places,
    );

    expect(place.kind).toBe("freguesia");
    expect(places.get(place.placeId ?? "")?.name).toBe("Santa Maria Maior");
  });

  it("places «Freguesia: Todas» at «Todo o concelho» with the concelho's point", () => {
    const place = placeLote(
      [{ distrito: "Leiria", concelho: "Porto de Mós", freguesia: "Todas" }],
      places,
    );

    const concelho = places.findConcelho("10", "Porto de Mós");

    expect(place).toMatchObject({
      kind: "todoConcelho",
      placeId: `${concelho?.id}:todo`,
      freguesiaCode: null,
      point: places.pointOf(concelho?.id ?? ""),
      pointApproximate: false,
    });
  });

  it("places an unknown freguesia at «Freguesia por identificar» with the concelho's point, marked ≈", () => {
    const place = placeLote(
      [
        {
          distrito: "Aveiro",
          concelho: "Oliveira de Azeméis",
          freguesia: "Freguesia de Lugar Nenhum",
        },
      ],
      places,
    );

    expect(place).toMatchObject({
      kind: "freguesiaPorIdentificar",
      placeId: "0113:porIdentificar",
      concelhoCode: "0113",
      point: places.pointOf("0113"),
      pointApproximate: true,
    });
  });

  it("places «Concelho: Todos» at «Todo o distrito», without a point", () => {
    expect(
      placeLote([{ distrito: "Coimbra", concelho: "Todos", freguesia: "Todas" }], places),
    ).toMatchObject({ kind: "todoDistrito", placeId: "06:todo", distritoCode: "06", point: null });
  });

  it("places «Distrito: Todos» at «Todo o país», without a point", () => {
    expect(
      placeLote([{ distrito: "Todos", concelho: "Todos", freguesia: "Todas" }], places),
    ).toMatchObject({ kind: "todoPais", placeId: "pais:todo", point: null });
  });

  it("does not place a lote with several places", () => {
    expect(
      placeLote(
        [
          {
            distrito: "Setúbal",
            concelho: "Alcácer do Sal",
            freguesia: "Freguesia de Santa Susana",
          },
          {
            distrito: "Setúbal",
            concelho: "Alcácer do Sal",
            freguesia: "Freguesia de Alcácer do Sal (Santiago)",
          },
        ],
        places,
      ),
    ).toMatchObject({ kind: "variosLocais", placeId: null, point: null });
  });

  it("places a place printed twice once", () => {
    const local = {
      distrito: "Coimbra",
      concelho: "Miranda do Corvo",
      freguesia: "Freguesia de Miranda do Corvo",
    };

    expect(placeLote([local, local], places).kind).toBe("freguesia");
  });

  it.each([
    [[]],
    [[{ distrito: "Aveiro", concelho: "Atlântida", freguesia: "Todas" }]],
    [[{ distrito: "Atlântida", concelho: "Todos", freguesia: "Todas" }]],
  ])("does not place a lote whose place the CAOP does not know: %j", (locais) => {
    expect(placeLote(locais, places)).toMatchObject({
      kind: "localizacaoDesconhecida",
      placeId: null,
      point: null,
    });
  });
});
