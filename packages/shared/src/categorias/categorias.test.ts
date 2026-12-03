import { describe, expect, it } from "vitest";
import {
  POR_CLASSIFICAR,
  categoriaOfCpv,
  categorias,
  cpvPrefixTable,
  findSubcategoria,
  subcategorias,
} from "./categorias";

describe("annex I of Lei n.º 41/2015", () => {
  it("lists the 5 categorias in order", () => {
    expect(categorias.map((categoria) => [categoria.id, categoria.name])).toEqual([
      ["1", "Edifícios e património construído"],
      ["2", "Vias de comunicação, obras de urbanização e outras infraestruturas"],
      ["3", "Obras hidráulicas"],
      ["4", "Instalações elétricas e mecânicas"],
      ["5", "Outros trabalhos"],
    ]);
  });

  it("lists 59 subcategorias, split 10, 11, 6, 19 and 13 across the categorias", () => {
    expect(subcategorias).toHaveLength(59);

    const perCategoria = categorias.map(
      (categoria) =>
        subcategorias.filter((subcategoria) => subcategoria.categoria === categoria.id).length,
    );

    expect(perCategoria).toEqual([10, 11, 6, 19, 13]);
  });

  it("finds a subcategoria by its code, categoria then number", () => {
    expect(findSubcategoria("2.10")).toEqual({
      id: "2.10",
      categoria: "2",
      number: 10,
      name: "Infraestruturas de desporto e lazer",
    });
    expect(findSubcategoria("4.19")?.name).toBe("Outras instalações mecânicas e eletromecânicas");
    expect(findSubcategoria("1.1")?.name).toBe("Estruturas e elementos de betão");
  });

  it("finds no subcategoria for a code that the annex does not list", () => {
    expect(findSubcategoria("1.11")).toBeUndefined();
    expect(findSubcategoria("6.1")).toBeUndefined();
    expect(findSubcategoria("")).toBeUndefined();
  });
});

describe("categoria of a CPV code", () => {
  it("maps a CPV under a clear prefix to its categoria", () => {
    expect(categoriaOfCpv("45233120")).toBe("2");
    expect(categoriaOfCpv("45210000")).toBe("1");
    expect(categoriaOfCpv("45311000")).toBe("4");
    expect(categoriaOfCpv("45240000")).toBe("3");
    expect(categoriaOfCpv("45111000")).toBe("5");
  });

  it("lets the longest matching prefix win over a shorter one", () => {
    // 4521 is 1.ª, but 45212221 (sports fields) is 2.ª.
    expect(categoriaOfCpv("45212221")).toBe("2");
    // 45252 is 4.ª, but 45252124 (dredging) is 3.ª.
    expect(categoriaOfCpv("45252124")).toBe("3");
    // 45262 is «Por classificar», but 45262330 (concrete repair) is 5.ª.
    expect(categoriaOfCpv("45262330")).toBe("5");
    // 4526 is «Por classificar», but 45261 (roofs) is 1.ª and 45261215 (solar roofs) is 4.ª.
    expect(categoriaOfCpv("45261000")).toBe("1");
    expect(categoriaOfCpv("45261215")).toBe("4");
  });

  it("gives «Por classificar» to generic and ambiguous codes", () => {
    expect(categoriaOfCpv("45000000")).toBe(POR_CLASSIFICAR);
    expect(categoriaOfCpv("45200000")).toBe(POR_CLASSIFICAR);
    expect(categoriaOfCpv("45453000")).toBe(POR_CLASSIFICAR);
    expect(categoriaOfCpv("45453100")).toBe(POR_CLASSIFICAR);
    expect(categoriaOfCpv("45454000")).toBe(POR_CLASSIFICAR);
  });

  it("gives «Por classificar» when no prefix matches, never a guess", () => {
    expect(categoriaOfCpv("45299999")).toBe(POR_CLASSIFICAR);
    expect(categoriaOfCpv("50000000")).toBe(POR_CLASSIFICAR);
    expect(categoriaOfCpv("")).toBe(POR_CLASSIFICAR);
  });

  it("ignores the check digit that the Diário da República prints after a hyphen", () => {
    expect(categoriaOfCpv("45233120-6")).toBe("2");
    expect(categoriaOfCpv(" 45233120-6 ")).toBe("2");
  });

  it("holds the approved 70-row table, one distinct digit prefix per row", () => {
    expect(cpvPrefixTable).toHaveLength(70);
    expect(new Set(cpvPrefixTable.map((row) => row.prefix)).size).toBe(70);

    for (const row of cpvPrefixTable) {
      expect(row.prefix).toMatch(/^\d{3,8}$/);
    }
  });

  it("maps every row's own prefix, padded to a full code, to that row's categoria unless a longer row applies", () => {
    for (const row of cpvPrefixTable) {
      const longer = cpvPrefixTable.some(
        (other) => other.prefix.length > row.prefix.length && other.prefix.startsWith(row.prefix),
      );

      if (longer) continue;

      expect(categoriaOfCpv(row.prefix.padEnd(8, "0"))).toBe(row.categoria);
    }
  });
});
