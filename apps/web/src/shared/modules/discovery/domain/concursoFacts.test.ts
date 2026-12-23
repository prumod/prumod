import { describe, expect, it } from "vitest";
import type { ListedLote } from "./loteList.js";
import { concursoFacts } from "./concursoFacts.js";

function lote(overrides: Partial<ListedLote> = {}): ListedLote {
  return {
    id: "lote",
    numero: 1,
    obra: "Obra",
    categoria: "1",
    categoriaOrigem: "cpv",
    valorCents: 100_000,
    place: { distrito: "Leiria", concelho: "Pombal", freguesia: "Carnide" },
    distanceKm: 17,
    pointApproximate: false,
    warnings: [],
    ...overrides,
  };
}

describe("concursoFacts", () => {
  it("derives ranges and unanimous locations from every lote", () => {
    const facts = concursoFacts([
      lote(),
      lote({
        id: "lote-2",
        numero: 2,
        valorCents: 95_000,
        place: { distrito: "Leiria", concelho: "Pombal", freguesia: "Redinha" },
        distanceKm: 34,
      }),
    ]);

    expect(facts.count).toBe(2);
    expect(facts.totalCents).toBe(195_000);
    expect(facts.values).toEqual({ min: 95_000, max: 100_000 });
    expect(facts.distances).toEqual({ min: 17, max: 34 });
    expect(facts.places).toHaveLength(2);
  });

  it("adds up 10,00 € split over three lotes to the cent, and again without one of them", () => {
    const lotes = [334, 333, 333].map((valorCents, index) =>
      lote({ id: `lote-${index + 1}`, numero: index + 1, valorCents }),
    );

    expect(concursoFacts(lotes).totalCents).toBe(1_000);
    expect(concursoFacts(lotes.slice(1)).totalCents).toBe(666);
  });

  it("leaves totals indeterminate when one lote lacks its value", () => {
    const facts = concursoFacts([lote(), lote({ id: "lote-2", valorCents: null })]);

    expect(facts.totalCents).toBeNull();
    expect(facts.values).toEqual({ min: 100_000, max: 100_000 });
  });

  it("lists categorias and places by lote number, whatever order the lotes arrive in", () => {
    const carnide = { distrito: "Leiria", concelho: "Pombal", freguesia: "Carnide" };
    const redinha = { distrito: "Leiria", concelho: "Pombal", freguesia: "Redinha" };
    const first = lote({ numero: 1, categoria: "1", place: carnide });
    const second = lote({ id: "lote-2", numero: 2, categoria: "2", place: redinha });

    const facts = concursoFacts([second, first]);

    expect(facts.categories).toEqual(["1", "2"]);
    expect(facts.places).toEqual([carnide, redinha]);
  });
});
