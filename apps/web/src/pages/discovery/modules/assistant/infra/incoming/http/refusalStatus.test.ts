import { describe, expect, it } from "vitest";
import { ConversationPositionConflict } from "../../../domain/exceptions/conversationPositionConflict.exception.js";
import { ChangeNotPending } from "../../../useCases/confirmChanges/confirmChanges.useCase.js";
import {
  AssistantUnavailable,
  ConversationTooLarge,
  DailyRequestLimitReached,
  InvalidMessageInput,
  RequestAborted,
} from "../../../useCases/sendMessage/sendMessage.useCase.js";
import { InvalidCitationExcerpt } from "../../../domain/Citation.value.js";
import { InvalidCitationTarget } from "../../../domain/CitationSource.value.js";
import { InvalidContextText } from "../../../domain/exceptions/invalidContextText.exception.js";
import { ContextItemNotFound } from "../../../domain/exceptions/contextItemNotFound.exception.js";
import { ContextItemSent } from "../../../domain/exceptions/contextItemSent.exception.js";
import { ExcerptNotInField } from "../../../domain/exceptions/excerptNotInField.exception.js";
import {
  CitationOutsideRadius,
  CitationTargetNotFound,
} from "../../../useCases/cite/cite.useCase.js";
import {
  CommentTargetNotFound,
  CommentTargetOutsideRadius,
} from "../../../useCases/comment/comment.useCase.js";
import { OriginConversationNotFound } from "../../../domain/exceptions/originConversationNotFound.exception.js";
import { OriginNotConfigured } from "../../../domain/exceptions/originNotConfigured.exception.js";
import { OriginUnauthorized } from "../../../domain/exceptions/originUnauthorized.exception.js";
import { OriginUnavailable } from "../../../domain/exceptions/originUnavailable.exception.js";
import { contextItemStatusOf } from "./contextItemResponse.js";
import {
  confirmChangesStatusOf,
  newConversationStatusOf,
  readOriginConversationStatusOf,
  revertStatusOf,
  sendMessageStatusOf,
} from "./refusalStatus.js";

describe("the HTTP status of an assistant refusal (#342)", () => {
  it("answers a request the assistant refuses with 429 for the daily limit and 413 for a conversation too large", () => {
    expect(sendMessageStatusOf(new DailyRequestLimitReached())).toBe(429);
    expect(sendMessageStatusOf(new ConversationTooLarge("x"))).toBe(413);
  });

  it("answers an unavailable assistant with 503, and a request closed before it answered with 499", () => {
    expect(sendMessageStatusOf(new AssistantUnavailable())).toBe(503);
    expect(sendMessageStatusOf(new RequestAborted())).toBe(499);
  });

  it("answers an invalid request with 400 and a conflicting position with 409", () => {
    expect(sendMessageStatusOf(new InvalidMessageInput())).toBe(400);
    expect(sendMessageStatusOf(new ConversationPositionConflict())).toBe(409);
  });

  it("answers a comment sent with a message as its comment would be: 400, 404 or 403", () => {
    expect(sendMessageStatusOf(new InvalidContextText("x"))).toBe(400);
    expect(sendMessageStatusOf(new CommentTargetNotFound("lotes", 1))).toBe(404);
    expect(sendMessageStatusOf(new CommentTargetOutsideRadius(["x"]))).toBe(403);
  });

  it("answers a confirmation that is no longer pending, or a conflicting position, with 409", () => {
    expect(confirmChangesStatusOf(new ChangeNotPending())).toBe(409);
    expect(confirmChangesStatusOf(new ConversationPositionConflict())).toBe(409);
  });

  it("answers a Reverter whose message is no longer in the conversation, or that a request holds, with 409", () => {
    expect(revertStatusOf(new ConversationPositionConflict())).toBe(409);
  });

  it("answers a «Nova conversa» that a request holds with 409", () => {
    expect(newConversationStatusOf(new ConversationPositionConflict())).toBe(409);
  });

  it("answers a conversation read through the origin as the origin answered: 401, 404, and 503 for an origin that is not configured or cannot be reached", () => {
    expect(readOriginConversationStatusOf(new OriginUnauthorized())).toBe(401);
    expect(readOriginConversationStatusOf(new OriginConversationNotFound())).toBe(404);
    expect(readOriginConversationStatusOf(new OriginNotConfigured())).toBe(503);
    expect(readOriginConversationStatusOf(new OriginUnavailable())).toBe(503);
  });

  it("answers a comment, citation, edit or delete on something unknown with 404", () => {
    expect(contextItemStatusOf(new ContextItemNotFound())).toBe(404);
    expect(contextItemStatusOf(new CommentTargetNotFound("lotes", 1))).toBe(404);
    expect(contextItemStatusOf(new CitationTargetNotFound())).toBe(404);
  });

  it("answers an edit or delete of a comment that already went with a message with 409", () => {
    expect(contextItemStatusOf(new ContextItemSent())).toBe(409);
  });

  it("answers a comment or citation on something outside the search radius with 403", () => {
    expect(contextItemStatusOf(new CommentTargetOutsideRadius(["x"]))).toBe(403);
    expect(contextItemStatusOf(new CitationOutsideRadius("lote"))).toBe(403);
  });

  it("answers an invalid comment text, citation excerpt or target, and an excerpt that is not in its field, with 400", () => {
    expect(contextItemStatusOf(new InvalidContextText("x"))).toBe(400);
    expect(contextItemStatusOf(new InvalidCitationExcerpt())).toBe(400);
    expect(contextItemStatusOf(new InvalidCitationTarget("titulo"))).toBe(400);
    expect(contextItemStatusOf(new ExcerptNotInField())).toBe(400);
  });
});
