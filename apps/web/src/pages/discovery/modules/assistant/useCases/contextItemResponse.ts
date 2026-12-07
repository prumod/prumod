import type { InvalidCitationExcerpt } from "../domain/Citation.value.js";
import type { InvalidCitationTarget } from "../domain/CitationSource.value.js";
import type { InvalidContextText } from "../domain/ContextItem.entity.js";
import type { ContextItemNotFound } from "../domain/exceptions/contextItemNotFound.exception.js";
import type { ContextItemSent } from "../domain/exceptions/contextItemSent.exception.js";
import type { ExcerptNotInField } from "../domain/exceptions/excerptNotInField.exception.js";
import type { CitationOutsideRadius, CitationTargetNotFound } from "./cite/cite.useCase.js";
import type {
  CommentTargetNotFound,
  CommentTargetOutsideRadius,
} from "./comment/comment.useCase.js";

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
 * The HTTP answer for a refused comment, citation, edit or delete. An item that is not the
 * person's reads as unknown (404), the same answer as one that never existed.
 */
export function contextItemRefusalResponse(refusal: ContextItemRefusal) {
  const status = refusal.match({
    ContextItemNotFound: () => 404,
    // A comment that went with a message is no longer the person's to change: a conflict.
    ContextItemSent: () => 409,
    CommentTargetNotFound: () => 404,
    CitationTargetNotFound: () => 404,
    CommentTargetOutsideRadius: () => 403,
    CitationOutsideRadius: () => 403,
    InvalidContextText: () => 400,
    InvalidCitationExcerpt: () => 400,
    InvalidCitationTarget: () => 400,
    ExcerptNotInField: () => 400,
  });

  return Response.json(
    { error: refusal.message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
