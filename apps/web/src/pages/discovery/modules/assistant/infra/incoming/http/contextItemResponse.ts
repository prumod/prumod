import { HttpStatus, type HttpStatusCode } from "../../../../../../../shared/api/httpStatus.js";
import { httpError } from "./httpError.js";
import type { InvalidCitationExcerpt } from "../../../domain/Citation.value.js";
import type { InvalidCitationTarget } from "../../../domain/CitationSource.value.js";
import type { InvalidContextText } from "../../../domain/exceptions/invalidContextText.exception.js";
import type { ContextItemNotFound } from "../../../domain/exceptions/contextItemNotFound.exception.js";
import type { ContextItemSent } from "../../../domain/exceptions/contextItemSent.exception.js";
import type { ExcerptNotInField } from "../../../domain/exceptions/excerptNotInField.exception.js";
import type {
  CitationOutsideRadius,
  CitationTargetNotFound,
} from "../../../useCases/cite/cite.useCase.js";
import type {
  CommentTargetNotFound,
  CommentTargetOutsideRadius,
} from "../../../useCases/comment/comment.useCase.js";

type ContextItemRefusal =
  | ContextItemNotFound
  | ContextItemSent
  | InvalidContextText
  | InvalidCitationExcerpt
  | InvalidCitationTarget
  | ExcerptNotInField
  | CommentTargetNotFound
  | CommentTargetOutsideRadius
  | CitationTargetNotFound
  | CitationOutsideRadius;

export function contextItemStatusOf(refusal: ContextItemRefusal): HttpStatusCode {
  return refusal.match({
    ContextItemNotFound: () => HttpStatus.NotFound,
    ContextItemSent: () => HttpStatus.Conflict,
    CommentTargetNotFound: () => HttpStatus.NotFound,
    CitationTargetNotFound: () => HttpStatus.NotFound,
    CommentTargetOutsideRadius: () => HttpStatus.Forbidden,
    CitationOutsideRadius: () => HttpStatus.Forbidden,
    InvalidContextText: () => HttpStatus.BadRequest,
    InvalidCitationExcerpt: () => HttpStatus.BadRequest,
    InvalidCitationTarget: () => HttpStatus.BadRequest,
    ExcerptNotInField: () => HttpStatus.BadRequest,
  });
}

export function contextItemRefusalResponse(refusal: ContextItemRefusal) {
  return httpError(contextItemStatusOf(refusal), refusal.message);
}
