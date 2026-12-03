import type { DiscoverySearch } from "../../discovery/discovery.js";
import type {
  AssistantModelMessage,
  AssistantRunOutcome,
  LoadedConversation,
  StoredAssistantStep,
} from "./conversation.types.js";

/** Complete turn payload committed atomically by ConversationRepository.saveTurn. */
export type SaveTurnRecord = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly conversationId: string;
  readonly createConversation: boolean;
  readonly message: {
    readonly id: string;
    readonly position: number;
    readonly kind: "request" | "comment";
    readonly text: string;
    readonly viewAtSend: DiscoverySearch;
    readonly turnInput: string;
    readonly createdAt: Date;
  };
  readonly run: {
    readonly id: string;
    readonly position: number;
    readonly modelMessages: readonly AssistantModelMessage[];
    readonly outcome: AssistantRunOutcome;
    readonly reply: string;
    readonly createdAt: Date;
  };
  readonly steps: readonly StoredAssistantStep[];
  /** Europe/Lisbon calendar day (YYYY-MM-DD) for daily request usage counting. */
  readonly usageDay: string;
};

/**
 * Private per-person conversation store (design «Data model», «Server functions»).
 * Every operation scopes strictly by (companyId, ownerUserId).
 */
export interface ConversationRepository {
  load(companyId: string, ownerUserId: string, todayLisbon: string): Promise<LoadedConversation>;
  saveTurn(turn: SaveTurnRecord): Promise<void>;
}
