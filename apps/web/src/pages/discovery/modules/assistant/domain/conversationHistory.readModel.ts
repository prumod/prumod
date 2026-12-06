import type { HistoryMessage } from "./conversation.types.js";

/** What `getConversation` reads: the messages the panel draws, in position order. */
export type ConversationHistoryReadModel = {
  readonly messages: readonly HistoryMessage[];
  /** Position of the last message the conversation's summary covers, or null without a summary. */
  readonly summarizedThrough: number | null;
  readonly nextPosition: number;
};
