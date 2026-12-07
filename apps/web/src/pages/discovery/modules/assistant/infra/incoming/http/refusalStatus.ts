import { HttpStatus, type HttpStatusCode } from "../../../../../../../shared/api/httpStatus.js";
import type { ConfirmChangesException } from "../../../useCases/confirmChanges/confirmChanges.useCase.js";
import type { SendMessageException } from "../../../useCases/sendMessage/sendMessage.useCase.js";

/**
 * The HTTP status of a refused request to the assistant. A daily limit is 429, a conversation too
 * large for the model 413, an unavailable assistant (or a request it could not finish) 503.
 */
export function sendMessageStatusOf(refusal: SendMessageException): HttpStatusCode {
  return refusal.match({
    InvalidMessageInput: () => HttpStatus.BadRequest,
    ConversationPositionConflict: () => HttpStatus.Conflict,
    DailyRequestLimitReached: () => HttpStatus.TooManyRequests,
    ConversationTooLarge: () => HttpStatus.PayloadTooLarge,
    AssistantUnavailable: () => HttpStatus.ServiceUnavailable,
    RequestAborted: () => HttpStatus.ServiceUnavailable,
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
