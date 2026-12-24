import type { Result } from "@prumod/shared/model";
import type { OriginConversationNotFound } from "./exceptions/originConversationNotFound.exception.js";
import type { OriginNotConfigured } from "./exceptions/originNotConfigured.exception.js";
import type { OriginUnauthorized } from "./exceptions/originUnauthorized.exception.js";
import type { OriginUnavailable } from "./exceptions/originUnavailable.exception.js";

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

export type OriginConversationRead = {
  readonly sessionId: string;
  readonly conversationId: string;
  readonly now: Date;
};

export interface AssistantOrigin {
  readConversationHeader(
    read: OriginConversationRead,
  ): Promise<Result<OriginConversationHeader, OriginRefusal>>;
}
