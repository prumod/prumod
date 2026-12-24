import type { Result } from "@prumod/shared/model";
import type { DiscoverySearch } from "../../../../../../shared/modules/discovery/discovery.js";
import type {
  AssistantModelMessage,
  AssistantRunOutcome,
  StepConfirmation,
  StoredAssistantStep,
  StoredDataChange,
} from "../../domain/conversation.js";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import type { ConversationHistoryReadModel } from "../../domain/conversationHistory.readModel.js";
import type { LoadedConversationReadModel } from "../../domain/loadedConversation.readModel.js";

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
  readonly summary?: { readonly messageId: string; readonly text: string };
  readonly contextItems?: {
    readonly added: readonly ContextItem[];
    readonly sentIds: readonly string[];
  };
  readonly usageDay: string;
  readonly claimUntil: Date;
};

export type StepAnswer = {
  readonly stepId: string;
  readonly confirmation: Extract<StepConfirmation, "applying" | "confirmed" | "cancelled">;
  readonly outcome: StoredAssistantStep["outcome"];
  readonly reason?: StoredAssistantStep["reason"];
  readonly effect: string;
  readonly dataChanges: readonly StoredDataChange[];
};

export type RecordAnswerRecord = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly messageId: string;
  readonly answer: StepAnswer;
  readonly claimUntil: Date;
};

export type RecordOutcomeRecord = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly messageId: string;
  readonly answer: StepAnswer & { readonly confirmation: "confirmed" };
};

export type SaveConfirmationRecord = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly messageId: string;
  readonly run: SaveTurnRecord["run"];
  readonly steps: readonly StoredAssistantStep[];
  readonly claimUntil: Date;
  readonly contextItems?: { readonly added: readonly ContextItem[] };
};

export type RequestClaim = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly usageDay: string;
  readonly now: Date;
  readonly until: Date;
};

export interface ConversationRepository {
  load(
    companyId: string,
    ownerUserId: string,
    todayLisbon: string,
  ): Promise<LoadedConversationReadModel>;
  history(companyId: string, ownerUserId: string): Promise<ConversationHistoryReadModel>;
  claimRequest(claim: RequestClaim): Promise<boolean>;
  holdsClaim(companyId: string, ownerUserId: string, until: Date): Promise<boolean>;
  releaseRequest(companyId: string, ownerUserId: string, until: Date): Promise<void>;
  saveTurn(turn: SaveTurnRecord): Promise<Result<void, ConversationPositionConflict>>;
  recordAnswer(record: RecordAnswerRecord): Promise<boolean>;
  recordOutcome(record: RecordOutcomeRecord): Promise<void>;
  saveConfirmation(
    confirmation: SaveConfirmationRecord,
  ): Promise<Result<void, ConversationPositionConflict>>;
  discardFrom(companyId: string, ownerUserId: string, fromPosition: number): Promise<void>;
  discardConversation(companyId: string, ownerUserId: string): Promise<void>;
}
