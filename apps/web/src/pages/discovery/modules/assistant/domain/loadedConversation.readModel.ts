import type {
  ConversationUsage,
  StoredConversationMessage,
  StoredConversationSummary,
} from "./conversation.types.js";

export type LoadedConversationReadModel = {
  readonly conversationId: string | null;
  /** Every message; those the summary covers have no runs. */
  readonly messages: readonly StoredConversationMessage[];
  /** Null before a compaction, and after Reverter or «Nova conversa» deleted the covered message. */
  readonly summary: StoredConversationSummary | null;
  readonly nextPosition: number;
  readonly usage: ConversationUsage;
};
