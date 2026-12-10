import type { Result } from "@prumod/shared/model";
import type { OriginConversationNotFound } from "./exceptions/originConversationNotFound.exception.js";
import type { OriginNotConfigured } from "./exceptions/originNotConfigured.exception.js";
import type { OriginUnauthorized } from "./exceptions/originUnauthorized.exception.js";
import type { OriginUnavailable } from "./exceptions/originUnavailable.exception.js";

/** What the assistant origin gives for a conversation of the person: the header, as it travels (ISO dates). */
export type OriginConversationHeader = {
  readonly id: string;
  readonly companyId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type OriginRefusal =
  | OriginNotConfigured
  | OriginUnauthorized
  | OriginConversationNotFound
  | OriginUnavailable;

/** One read: the person's session, the conversation, and the time that the assertion's expiry counts from. */
export type OriginConversationRead = {
  readonly sessionId: string;
  readonly conversationId: string;
  readonly now: Date;
};

/**
 * The assistant origin on the owner's PC, as the Worker sees it. The origin judges the session, the
 * person's approved access and the conversation's ownership; it answers only for the person's own.
 */
export interface AssistantOrigin {
  readConversationHeader(
    read: OriginConversationRead,
  ): Promise<Result<OriginConversationHeader, OriginRefusal>>;
}
