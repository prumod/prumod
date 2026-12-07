import { describe, expect, it } from "vitest";
import { CategoriaNothingToChange } from "../../../domain/exceptions/categoriaNothingToChange.exception.js";
import { ComparisonLoteNotFound } from "../../../domain/exceptions/comparisonLoteNotFound.exception.js";
import { ComparisonLoteOutsideRadius } from "../../../domain/exceptions/comparisonLoteOutsideRadius.exception.js";
import { ConcursoNotFound } from "../../../domain/exceptions/concursoNotFound.exception.js";
import { ConcursoOutsideRadius } from "../../../domain/exceptions/concursoOutsideRadius.exception.js";
import { LoteNotFound } from "../../../domain/exceptions/loteNotFound.exception.js";
import { LoteOutsideRadius } from "../../../domain/exceptions/loteOutsideRadius.exception.js";
import { categoriaStatusOf, comparisonStatusOf, consultaStatusOf } from "./refusalStatus.js";

describe("the HTTP status of a discovery refusal (#342)", () => {
  it("answers a consulta with 404 for an unknown concurso and 403 for one outside the radius", () => {
    expect(consultaStatusOf(new ConcursoNotFound(50))).toBe(404);
    expect(consultaStatusOf(new ConcursoOutsideRadius(50))).toBe(403);
  });

  it("answers a comparison with 404 for an unknown lote and 403 for one outside the radius", () => {
    expect(comparisonStatusOf(new ComparisonLoteNotFound(50))).toBe(404);
    expect(comparisonStatusOf(new ComparisonLoteOutsideRadius(50))).toBe(403);
  });

  it("answers a categoria with 404, 403 or 422 for an unknown lote, one outside the radius, or nothing to change", () => {
    expect(categoriaStatusOf(new LoteNotFound({ message: "x" }))).toBe(404);
    expect(categoriaStatusOf(new LoteOutsideRadius({ message: "x" }))).toBe(403);
    expect(categoriaStatusOf(new CategoriaNothingToChange({ message: "x" }))).toBe(422);
  });

  it("does not compile a consulta status that names only some refusals", () => {
    const partial = (refusal: ConcursoNotFound | ConcursoOutsideRadius) =>
      // @ts-expect-error ConcursoOutsideRadius has no branch here, so the mapping is not exhaustive
      refusal.match({ ConcursoNotFound: () => 404 });

    expect(partial(new ConcursoNotFound(50))).toBe(404);
  });
});
