import type {
  ConversationUsage,
  StoredConversationMessage,
  StoredConversationSummary,
} from "./conversation.js";

export type LoadedConversationReadModel = {
  readonly conversationId: string | null;
  readonly messages: readonly StoredConversationMessage[];
  readonly summary: StoredConversationSummary | null;
  readonly nextPosition: number;
  readonly usage: ConversationUsage;
};
