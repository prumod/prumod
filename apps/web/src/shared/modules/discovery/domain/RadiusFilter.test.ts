import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import { RadiusFilter } from "./RadiusFilter.js";

const places = PlaceCatalogue.caop2025();

const leiria = {
  location: { latitude: 39.7436, longitude: -8.8071 },
  radius: 50,
};

function loteAt(
  kmNorth: number,
  overrides: Partial<CandidateLoteReadModel> = {},
): CandidateLoteReadModel {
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
      plataforma: null,
      publicationDate: "2026-12-02",
      deadline: null,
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
    // result verification
    expect(new RadiusFilter(leiria, places).admits(loteAt(km))).toBe(inside);
  });

  it("measures the radius with the same rounding as the distance it shows", () => {
    // result verification
    const filter = new RadiusFilter(leiria, places);
    const lote = loteAt(50.4);

    expect(filter.distanceKmOf(lote)).toBe(50);
    expect(filter.admits(lote)).toBe(true);
  });

  it("admits «Todo o país», and both kinds of unplaced lote, whatever the radius", () => {
    // result verification
    const filter = new RadiusFilter({ ...leiria, radius: 1 }, places);

    for (const placeKind of ["todoPais", "variosLocais", "localizacaoDesconhecida"] as const)
      expect(filter.admits(loteAt(0, { placeKind, placeId: null, ...withoutPoint }))).toBe(true);
  });

  it.each([
    ["06", true],
    ["08", false],
  ])("a «Todo o distrito» lote of the distrito %s is inside: %s", (distritoCode, inside) => {
    // result verification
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

      // Figueira da Foz: its point is 51 km from Leiria, a freguesia of it is inside 50 km.
      // result verification
      expect(filter.admitsPlace("0605")).toBe(true);
    });

    it("does not admit a concelho with nothing inside the radius, nor an unknown place", () => {
      const filter = new RadiusFilter(leiria, places);

      // result verification
      expect(filter.admitsPlace("1301")).toBe(false);
      expect(filter.admitsPlace("999999")).toBe(false);
    });
  });
});
