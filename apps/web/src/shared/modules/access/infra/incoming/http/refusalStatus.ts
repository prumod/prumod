import { HttpStatus, type HttpStatusCode } from "../../../../../api/httpStatus.js";
import type { ChangeAccessRefusal } from "../../../useCases/changeAccess/changeAccess.useCase.js";

/** The HTTP status of a refused access change, including 409 for a lost compare-and-swap. */
export function changeAccessStatusOf(refusal: ChangeAccessRefusal): HttpStatusCode {
  return refusal.match({
    PersonNotFound: () => HttpStatus.NotFound,
    AccessChangedConcurrently: () => HttpStatus.Conflict,
    CannotChangeOwnAccess: () => HttpStatus.Forbidden,
    AdministratorRequired: () => HttpStatus.Forbidden,
  });
}
