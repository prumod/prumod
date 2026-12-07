import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import { listedLoteOf } from "./listedLote.js";
import { RadiusFilter } from "./RadiusFilter.js";

// Typical tests: the ⚠ reasons of a lote, from the facts the collector stores.

const places = PlaceCatalogue.caop2025();

const lote: CandidateLoteReadModel = {
  id: "lote",
  numero: 1,
  obra: "Obra",
  placeKind: "freguesia",
  placeId: "100934",
  distritoCode: "10",
  latitude: 39.7579,
  longitude: -8.84829,
  pointApproximate: false,
  valorCents: 22_000_000,
  prazoExecucaoDias: 180,
  categoriaCpv: "1",
  categoriaManual: null,
  concurso: {
    id: "concurso",
    titulo: "Obra",
    entidadeId: "entidade",
    entidadeDesignacao: "Município de teste",
    publicationDate: "2026-12-02",
    deadline: new Date("2026-12-14T17:00:00Z"),
    alterado: false,
    intencaoCancelamento: false,
    lotesAlterados: false,
  },
};

function warningsOf(
  change: Partial<Omit<CandidateLoteReadModel, "concurso">> & {
    concurso?: Partial<CandidateLoteReadModel["concurso"]>;
  },
) {
  const radius = new RadiusFilter(
    { location: { latitude: 39.7436, longitude: -8.8071 }, radius: 50 },
    places,
  );

  return listedLoteOf(
    { ...lote, ...change, concurso: { ...lote.concurso, ...change.concurso } },
    radius,
    places,
  ).warnings;
}

describe("the ⚠ reasons of a lote", () => {
  it("has none when the anúncio gives the place, the valor and the deadline", () => {
    // result verification
    expect(warningsOf({})).toEqual([]);
  });

  it("lists, in this order, the place, the missing valor, the changed lotes and the missing deadline", () => {
    // result verification
    expect(
      warningsOf({
        placeKind: "variosLocais",
        placeId: null,
        valorCents: null,
        concurso: { lotesAlterados: true, deadline: null },
      }),
    ).toEqual(["variosLocais", "valorNaoIndicado", "lotesAlterados", "prazoNaoIndicado"]);
  });

  it("never marks the estado «Intenção de cancelamento» as a ⚠", () => {
    // result verification
    expect(warningsOf({ concurso: { intencaoCancelamento: true } })).toEqual([]);
  });
});
