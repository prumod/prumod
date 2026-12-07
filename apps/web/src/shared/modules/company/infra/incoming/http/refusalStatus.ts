import { HttpStatus, type HttpStatusCode } from "../../../../../api/httpStatus.js";
import type { UpdateCompanyProfileException } from "../../../useCases/updateCompanyProfile/updateCompanyProfile.useCase.js";

/** The HTTP status of a refused profile: invalid values 400, nothing to change 422. */
export function updateCompanyProfileStatusOf(
  refusal: UpdateCompanyProfileException,
): HttpStatusCode {
  return refusal.match({
    InvalidCompanyProfile: () => HttpStatus.BadRequest,
    NothingToChange: () => HttpStatus.UnprocessableContent,
  });
}
