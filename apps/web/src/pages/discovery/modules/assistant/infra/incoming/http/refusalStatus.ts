import { HttpStatus, type HttpStatusCode } from "../../../../../../../shared/api/httpStatus.js";
import type { ConfirmChangesException } from "../../../useCases/confirmChanges/confirmChanges.useCase.js";
import type { NewConversationException } from "../../../useCases/newConversation/newConversation.useCase.js";
import type { RevertException } from "../../../useCases/revert/revert.useCase.js";
import type { SendMessageException } from "../../../useCases/sendMessage/sendMessage.useCase.js";
import type { ReadOriginConversationException } from "../../../useCases/readOriginConversation/readOriginConversation.useCase.js";
import { contextItemStatusOf } from "./contextItemResponse.js";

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

export function confirmChangesStatusOf(refusal: ConfirmChangesException): HttpStatusCode {
  return refusal.match({
    ChangeNotPending: () => HttpStatus.Conflict,
    ConversationPositionConflict: () => HttpStatus.Conflict,
  });
}

export function revertStatusOf(refusal: RevertException): HttpStatusCode {
  return refusal.match({
    ConversationPositionConflict: () => HttpStatus.Conflict,
  });
}

export function newConversationStatusOf(refusal: NewConversationException): HttpStatusCode {
  return refusal.match({
    ConversationPositionConflict: () => HttpStatus.Conflict,
  });
}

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
