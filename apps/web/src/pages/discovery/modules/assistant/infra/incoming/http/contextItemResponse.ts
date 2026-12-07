import { HttpStatus, type HttpStatusCode } from "../../../../../../../shared/api/httpStatus.js";
import type { InvalidCitationExcerpt } from "../../../domain/Citation.value.js";
import type { InvalidCitationTarget } from "../../../domain/CitationSource.value.js";
import type { InvalidContextText } from "../../../domain/ContextItem.entity.js";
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

/**
 * The HTTP status of a refused comment, citation, edit or delete. An item that is not the person's
 * reads as unknown (404), the same answer as one that never existed.
 */
export function contextItemStatusOf(refusal: ContextItemRefusal): HttpStatusCode {
  return refusal.match({
    ContextItemNotFound: () => HttpStatus.NotFound,
    // A comment that went with a message is no longer the person's to change: a conflict.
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

/** The HTTP answer for a refused comment, citation, edit or delete: its status and the message. */
export function contextItemRefusalResponse(refusal: ContextItemRefusal) {
  return Response.json(
    { error: refusal.message },
    { status: contextItemStatusOf(refusal), headers: { "Cache-Control": "no-store" } },
  );
}
