import { describe, expect, it } from "vitest";
import { Alvara, CompanyLocation, Radius } from "./company.js";

describe("the company's value objects", () => {
  it.each([1, 50, 200])("accepts a radius of %s km", (km) => {
    // result verification
    expect(Radius.of(km).km).toBe(km);
  });

  it.each([0, 201, 50.5, Number.NaN])("refuses a radius of %s km", (km) => {
    // result verification
    expect(() => Radius.of(km)).toThrow(RangeError);
  });

  it("starts at 50 km", () => {
    // result verification
    expect(Radius.default().equals(Radius.of(50))).toBe(true);
  });

  it("refuses a location outside the globe or without a place name", () => {
    // result verification
    expect(() => CompanyLocation.of("Leiria", 91, 0)).toThrow(RangeError);
    expect(() => CompanyLocation.of("Leiria", 0, -181)).toThrow(RangeError);
    expect(() => CompanyLocation.of(" ", 39, -8)).toThrow(RangeError);
  });

  it("keeps the alvará in annex I order and names its categorias once", () => {
    // result verification
    const alvara = Alvara.of([
      { subcategoria: "2.1", classe: 3 },
      { subcategoria: "1.10", classe: 1 },
      { subcategoria: "1.2", classe: 4 },
    ]);

    expect(alvara.entries.map((entry) => entry.subcategoria)).toEqual(["1.2", "1.10", "2.1"]);
    expect(alvara.categorias()).toEqual(["1", "2"]);
  });

  it("refuses a subcategoria annex I lacks, a classe outside 1 to 9, and a repeated subcategoria", () => {
    // result verification
    expect(() => Alvara.of([{ subcategoria: "9.9", classe: 1 }])).toThrow(RangeError);
    expect(() => Alvara.of([{ subcategoria: "1.1", classe: 10 }])).toThrow(RangeError);
    expect(() =>
      Alvara.of([
        { subcategoria: "1.1", classe: 1 },
        { subcategoria: "1.1", classe: 2 },
      ]),
    ).toThrow(RangeError);
  });
});
