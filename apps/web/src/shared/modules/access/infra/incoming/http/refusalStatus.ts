import { HttpStatus, type HttpStatusCode } from "../../../../../api/httpStatus.js";
import type { ChangeAccessRefusal } from "../../../useCases/changeAccess/changeAccess.useCase.js";

export function changeAccessStatusOf(refusal: ChangeAccessRefusal): HttpStatusCode {
  return refusal.match({
    PersonNotFound: () => HttpStatus.NotFound,
    AccessChangedConcurrently: () => HttpStatus.Conflict,
    CannotChangeOwnAccess: () => HttpStatus.Forbidden,
    AdministratorRequired: () => HttpStatus.Forbidden,
  });
}
