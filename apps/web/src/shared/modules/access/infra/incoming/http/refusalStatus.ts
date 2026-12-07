import { HttpStatus, type HttpStatusCode } from "../../../../../api/httpStatus.js";
import type { ChangeAccessRefusal } from "../../../useCases/changeAccess/changeAccess.useCase.js";

/** The HTTP status of a refused access change: an unknown person 404, a change the domain refuses 403. */
export function changeAccessStatusOf(refusal: ChangeAccessRefusal): HttpStatusCode {
  return refusal.match({
    PersonNotFound: () => HttpStatus.NotFound,
    CannotChangeOwnAccess: () => HttpStatus.Forbidden,
    AdministratorRequired: () => HttpStatus.Forbidden,
  });
}
