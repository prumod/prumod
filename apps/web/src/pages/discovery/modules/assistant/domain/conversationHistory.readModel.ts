import type { HistoryMessage } from "./conversation.js";

export type ConversationHistoryReadModel = {
  readonly messages: readonly HistoryMessage[];
  readonly summarizedThrough: number | null;
  readonly nextPosition: number;
};
