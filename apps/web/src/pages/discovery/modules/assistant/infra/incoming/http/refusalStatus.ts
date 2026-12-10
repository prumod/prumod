import { HttpStatus, type HttpStatusCode } from "../../../../../../../shared/api/httpStatus.js";
import type { ConfirmChangesException } from "../../../useCases/confirmChanges/confirmChanges.useCase.js";
import type { NewConversationException } from "../../../useCases/newConversation/newConversation.useCase.js";
import type { RevertException } from "../../../useCases/revert/revert.useCase.js";
import type { SendMessageException } from "../../../useCases/sendMessage/sendMessage.useCase.js";
import type { ReadOriginConversationException } from "../../../useCases/readOriginConversation/readOriginConversation.useCase.js";
import { contextItemStatusOf } from "./contextItemResponse.js";

/**
 * The HTTP status of a refused request to the assistant. A daily limit is 429, a conversation too
 * large for the model 413, an unavailable assistant 503, and a request that the person closed before
 * the assistant answered 499 (the client is gone: it is not a server error). A comment sent with a
 * message is refused with the status its comment would have.
 */
export function sendMessageStatusOf(refusal: SendMessageException): HttpStatusCode {
  return refusal.match({
    InvalidMessageInput: () => HttpStatus.BadRequest,
    ConversationPositionConflict: () => HttpStatus.Conflict,
    DailyRequestLimitReached: () => HttpStatus.TooManyRequests,
    ConversationTooLarge: () => HttpStatus.PayloadTooLarge,
    AssistantUnavailable: () => HttpStatus.ServiceUnavailable,
    RequestAborted: () => HttpStatus.ClientClosedRequest,
    InvalidContextText: (e) => contextItemStatusOf(e),
    CommentTargetNotFound: (e) => contextItemStatusOf(e),
    CommentTargetOutsideRadius: (e) => contextItemStatusOf(e),
  });
}

/**
 * The HTTP status of a failed confirmation. Both ways it fails mean the pending changes it answers
 * are no longer the conversation's, so the page reloads the conversation (design «Assistant loop», A30).
 */
export function confirmChangesStatusOf(refusal: ConfirmChangesException): HttpStatusCode {
  return refusal.match({
    ChangeNotPending: () => HttpStatus.Conflict,
    ConversationPositionConflict: () => HttpStatus.Conflict,
  });
}

/**
 * The HTTP status of a refused Reverter: the message the page names is not in the person's
 * conversation any more (a stale page, or a message that a reply deleted), so the page reads the
 * conversation again (design «Assistant loop», A30).
 */
export function revertStatusOf(refusal: RevertException): HttpStatusCode {
  return refusal.match({
    ConversationPositionConflict: () => HttpStatus.Conflict,
  });
}

/**
 * The HTTP status of a refused «Nova conversa»: a send or a confirmation holds the conversation, so
 * the page reads the conversation again once it ends (design «One request at a time per conversation»).
 */
export function newConversationStatusOf(refusal: NewConversationException): HttpStatusCode {
  return refusal.match({
    ConversationPositionConflict: () => HttpStatus.Conflict,
  });
}

/**
 * The HTTP status of a conversation read through the assistant origin: the origin's own 401 and
 * 404 as they came, and 503 when the origin is not configured or cannot give a verified answer.
 */
export function readOriginConversationStatusOf(
  refusal: ReadOriginConversationException,
): HttpStatusCode {
  return refusal.match({
    OriginUnauthorized: () => HttpStatus.Unauthorized,
    OriginConversationNotFound: () => HttpStatus.NotFound,
    OriginNotConfigured: () => HttpStatus.ServiceUnavailable,
    OriginUnavailable: () => HttpStatus.ServiceUnavailable,
  });
}
