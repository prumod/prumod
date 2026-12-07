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
import { confirmChangesStatusOf, sendMessageStatusOf } from "./refusalStatus.js";

describe("the HTTP status of an assistant refusal (#342)", () => {
  it("answers a request the assistant refuses with 429 for the daily limit and 413 for a conversation too large", () => {
    expect(sendMessageStatusOf(new DailyRequestLimitReached())).toBe(429);
    expect(sendMessageStatusOf(new ConversationTooLarge("x"))).toBe(413);
  });

  it("answers an unavailable assistant, or a request aborted before it answered, with 503", () => {
    expect(sendMessageStatusOf(new AssistantUnavailable())).toBe(503);
    expect(sendMessageStatusOf(new RequestAborted())).toBe(503);
  });

  it("answers an invalid request with 400 and a conflicting position with 409", () => {
    expect(sendMessageStatusOf(new InvalidMessageInput())).toBe(400);
    expect(sendMessageStatusOf(new ConversationPositionConflict())).toBe(409);
  });

  it("answers a confirmation that is no longer pending, or a conflicting position, with 409", () => {
    expect(confirmChangesStatusOf(new ChangeNotPending())).toBe(409);
    expect(confirmChangesStatusOf(new ConversationPositionConflict())).toBe(409);
  });
});
