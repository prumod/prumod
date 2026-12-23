import { HttpStatus, type HttpStatusCode } from "../../../../../api/httpStatus.js";
import type { ComparisonLoteNotFound } from "../../../domain/exceptions/comparisonLoteNotFound.exception.js";
import type { ComparisonLoteOutsideRadius } from "../../../domain/exceptions/comparisonLoteOutsideRadius.exception.js";
import type { ConcursoNotFound } from "../../../domain/exceptions/concursoNotFound.exception.js";
import type { ConcursoOutsideRadius } from "../../../domain/exceptions/concursoOutsideRadius.exception.js";
import type { SetLoteCategoriaException } from "../../../useCases/setLoteCategoria/setLoteCategoria.useCase.js";

export function consultaStatusOf(
  refusal: ConcursoNotFound | ConcursoOutsideRadius,
): HttpStatusCode {
  return refusal.match({
    ConcursoNotFound: () => HttpStatus.NotFound,
    ConcursoOutsideRadius: () => HttpStatus.Forbidden,
  });
}

export function comparisonStatusOf(
  refusal: ComparisonLoteNotFound | ComparisonLoteOutsideRadius,
): HttpStatusCode {
  return refusal.match({
    ComparisonLoteNotFound: () => HttpStatus.NotFound,
    ComparisonLoteOutsideRadius: () => HttpStatus.Forbidden,
  });
}

export function categoriaStatusOf(refusal: SetLoteCategoriaException): HttpStatusCode {
  return refusal.match({
    LoteNotFound: () => HttpStatus.NotFound,
    LoteOutsideRadius: () => HttpStatus.Forbidden,
    CategoriaNothingToChange: () => HttpStatus.UnprocessableContent,
  });
}
