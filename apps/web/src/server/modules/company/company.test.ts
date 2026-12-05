import type { Result } from "@prumod/shared/model";
import { describe, expect, it } from "vitest";
import { Alvara, CompanyLocation, SearchRadius } from "./company.js";
import { DuplicateSubcategoria } from "./domain/duplicateSubcategoria.exception.js";
import { InvalidClasse } from "./domain/invalidClasse.exception.js";
import { InvalidLatitude } from "./domain/invalidLatitude.exception.js";
import { InvalidLongitude } from "./domain/invalidLongitude.exception.js";
import { InvalidSearchRadius } from "./domain/invalidSearchRadius.exception.js";
import { MissingLocationLabel } from "./domain/missingLocationLabel.exception.js";
import { UnknownSubcategoria } from "./domain/unknownSubcategoria.exception.js";

/** The exception a refused `Result` holds, or undefined when the result succeeded. */
function refusal(result: Result<unknown, unknown>) {
  return result.isOk ? undefined : result.error;
}

describe("the company's value objects", () => {
  it.each([1, 50, 200])("accepts a search radius of %s km", (km) => {
    // result verification
    expect(SearchRadius.make(km)).toBe(km);
  });

  it.each([0, 201, 50.5, Number.NaN])("refuses a search radius of %s km", (km) => {
    // result verification
    expect(refusal(SearchRadius.make.result(km))).toBeInstanceOf(InvalidSearchRadius);
  });

  it("starts at 50 km", () => {
    // result verification
    expect(SearchRadius.default()).toBe(50);
  });

  it("refuses a location outside the globe or without a place name", () => {
    // result verification
    expect(
      refusal(CompanyLocation.make.result({ label: "Leiria", latitude: 91, longitude: 0 })),
    ).toBeInstanceOf(InvalidLatitude);
    expect(
      refusal(CompanyLocation.make.result({ label: "Leiria", latitude: 0, longitude: -181 })),
    ).toBeInstanceOf(InvalidLongitude);
    expect(
      refusal(CompanyLocation.make.result({ label: " ", latitude: 39, longitude: -8 })),
    ).toBeInstanceOf(MissingLocationLabel);
  });

  it("keeps the alvará in annex I order and names its categorias once", () => {
    // result verification
    const alvara = Alvara.make([
      { subcategoria: "2.1", classe: 3 },
      { subcategoria: "1.10", classe: 1 },
      { subcategoria: "1.2", classe: 4 },
    ]);

    expect(alvara.entries.map((entry) => entry.subcategoria)).toEqual(["1.2", "1.10", "2.1"]);
    expect(Alvara.categorias(alvara)).toEqual(["1", "2"]);
  });

  it("refuses a subcategoria annex I lacks, a classe outside 1 to 9, and a repeated subcategoria", () => {
    // result verification
    expect(refusal(Alvara.make.result([{ subcategoria: "9.9", classe: 1 }]))).toBeInstanceOf(
      UnknownSubcategoria,
    );
    expect(refusal(Alvara.make.result([{ subcategoria: "1.1", classe: 10 }]))).toBeInstanceOf(
      InvalidClasse,
    );
    expect(
      refusal(
        Alvara.make.result([
          { subcategoria: "1.1", classe: 1 },
          { subcategoria: "1.1", classe: 2 },
        ]),
      ),
    ).toBeInstanceOf(DuplicateSubcategoria);
  });

  it("throws when a value is built from input known to be invalid", () => {
    // result verification
    expect(() => SearchRadius.make(0)).toThrow();
  });
});
