import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import type { PublicLoteReadModel } from "./candidateLote.readModel.js";
import { placeTreeOf } from "./placeTree.js";
import { RadiusFilter } from "./RadiusFilter.js";

const places = PlaceCatalogue.caop2025();

const leiria = {
  location: { latitude: 39.7436, longitude: -8.8071 },
  radius: 50,
};

function loteAt(
  kmNorth: number,
  overrides: Partial<PublicLoteReadModel> = {},
): PublicLoteReadModel {
  return {
    id: "lote",
    numero: 1,
    obra: "Obra",
    placeKind: "freguesia",
    placeId: "100934",
    distritoCode: "10",
    latitude: leiria.location.latitude + ((kmNorth / 6371.0088) * 180) / Math.PI,
    longitude: leiria.location.longitude,
    pointApproximate: false,
    valorCents: null,
    prazoExecucaoDias: null,
    categoriaCpv: null,
    concurso: {
      id: "concurso",
      titulo: "Obra",
      entidadeId: "entidade",
      entidadeDesignacao: "Município de teste",
      publicationDate: "2026-12-02",
      deadline: null,
      alterado: false,
      intencaoCancelamento: false,
      lotesAlterados: false,
    },
    ...overrides,
  };
}

const withoutPoint = { latitude: null, longitude: null };

describe("RadiusFilter", () => {
  it.each([
    [30.4, true],
    [50.4, true],
    [50.5, false],
    [62, false],
  ])("a lote at %s km with a radius of 50 km is inside: %s", (km, inside) => {
    expect(new RadiusFilter(leiria, places).admits(loteAt(km))).toBe(inside);
  });

  it("measures the radius with the same rounding as the distance it shows", () => {
    const filter = new RadiusFilter(leiria, places);
    const lote = loteAt(50.4);

    expect(filter.distanceKmOf(lote)).toBe(50);
    expect(filter.admits(lote)).toBe(true);
  });

  it("admits «Todo o país», and both kinds of unplaced lote, whatever the radius", () => {
    const filter = new RadiusFilter({ ...leiria, radius: 1 }, places);

    for (const placeKind of ["todoPais", "variosLocais", "localizacaoDesconhecida"] as const)
      expect(filter.admits(loteAt(0, { placeKind, placeId: null, ...withoutPoint }))).toBe(true);
  });

  it.each([
    ["06", true],
    ["08", false],
  ])("a «Todo o distrito» lote of the distrito %s is inside: %s", (distritoCode, inside) => {
    const lote = loteAt(0, {
      placeKind: "todoDistrito",
      placeId: `${distritoCode}:todo`,
      distritoCode,
      ...withoutPoint,
    });

    expect(new RadiusFilter(leiria, places).admits(lote)).toBe(inside);
  });

  describe("a place of the catalogue", () => {
    it("admits a concelho whose own point is outside the radius when a freguesia of it is inside", () => {
      const filter = new RadiusFilter(leiria, places);

      expect(filter.admitsPlace("0605")).toBe(true);
    });

    it("does not admit a concelho with nothing inside the radius, nor an unknown place", () => {
      const filter = new RadiusFilter(leiria, places);

      expect(filter.admitsPlace("1301")).toBe(false);
      expect(filter.admitsPlace("999999")).toBe(false);
    });

    it("hydrates independent place trees from the bounded area cache across repeated and evicted areas", () => {
      const first = placeTreeOf(places, new RadiusFilter(leiria, places), new Map([["100934", 3]]));

      const second = placeTreeOf(
        places,
        new RadiusFilter(leiria, places),
        new Map([["100934", 1]]),
      );

      expect(first).not.toBe(second);
      expect(first.children.find((d) => d.id === "10")?.lotes).toBe(3);
      expect(second.children.find((d) => d.id === "10")?.lotes).toBe(1);

      for (let i = 1; i <= 70; i++) {
        placeTreeOf(places, new RadiusFilter({ ...leiria, radius: 10 + i }, places), new Map());
      }

      const afterEviction = placeTreeOf(
        places,
        new RadiusFilter(leiria, places),
        new Map([["100934", 3]]),
      );

      expect(afterEviction).toEqual(first);
    });
  });
});
