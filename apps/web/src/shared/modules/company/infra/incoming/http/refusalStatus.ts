import { HttpStatus, type HttpStatusCode } from "../../../../../api/httpStatus.js";
import type { UpdateCompanyProfileException } from "../../../useCases/updateCompanyProfile/updateCompanyProfile.useCase.js";

export function updateCompanyProfileStatusOf(
  refusal: UpdateCompanyProfileException,
): HttpStatusCode {
  return refusal.match({
    InvalidCompanyProfile: () => HttpStatus.BadRequest,
    NothingToChange: () => HttpStatus.UnprocessableContent,
  });
}
