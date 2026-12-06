import type { ContextItemNotFound } from "../domain/exceptions/contextItemNotFound.exception.js";
import type { InvalidContextText } from "../domain/ContextItem.entity.js";
import type {
  CommentTargetNotFound,
  CommentTargetOutsideRadius,
} from "./comment/comment.useCase.js";

type ContextItemRefusal =
  | ContextItemNotFound
  | InvalidContextText
  | CommentTargetNotFound
  | CommentTargetOutsideRadius;

const statusOf: Record<ContextItemRefusal["_tag"], number> = {
  ContextItemNotFound: 404,
  CommentTargetNotFound: 404,
  CommentTargetOutsideRadius: 403,
  InvalidContextText: 400,
};

/**
 * The HTTP answer for a refused comment, edit or delete. An item that is not the person's reads as
 * unknown (404), the same answer as one that never existed.
 */
export function contextItemRefusalResponse(refusal: ContextItemRefusal) {
  return Response.json(
    { error: refusal.message },
    { status: statusOf[refusal._tag], headers: { "Cache-Control": "no-store" } },
  );
}
