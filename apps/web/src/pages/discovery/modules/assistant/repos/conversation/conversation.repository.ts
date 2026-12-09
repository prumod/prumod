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
  /**
   * A compaction made by this request: the summary of everything up to and including
   * `messageId`, which replaces the conversation's earlier summary.
   */
  readonly summary?: { readonly messageId: string; readonly text: string };
  /**
   * The context items of this turn. `added` are items this request creates (the assistant's, which
   * carry this message as their writer; a comment message's own, which carry it as their sender);
   * `sentIds` are unsent items of the person that this message now carries.
   */
  readonly contextItems?: {
    readonly added: readonly ContextItem[];
    readonly sentIds: readonly string[];
  };
  /** Europe/Lisbon calendar day (YYYY-MM-DD) for daily request usage counting. */
  readonly usageDay: string;
  /**
   * The end of the claim this request took (`RequestClaim.until`). Saving ends that claim only
   * while the conversation still holds it, as `releaseRequest` does.
   */
  readonly claimUntil: Date;
};

/**
 * The person's answer to one data change, with the outcome of the change it applied. An `applying`
 * answer is the intent a confirmation records before it writes: the outcome the change is planned
 * to have, with its old and new values read just before the write.
 */
export type StepAnswer = {
  readonly stepId: string;
  readonly confirmation: Extract<StepConfirmation, "applying" | "confirmed" | "cancelled">;
  readonly outcome: StoredAssistantStep["outcome"];
  readonly reason?: StoredAssistantStep["reason"];
  readonly effect: string;
  readonly dataChanges: readonly StoredDataChange[];
};

/** One answer, stored on its own, before the change it confirms is written or once it was not. */
export type RecordAnswerRecord = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly messageId: string;
  readonly answer: StepAnswer;
  /** The end of the request's claim: the answer is stored only while the claim is still its own. */
  readonly claimUntil: Date;
};

/** What the write of a change that was `applying` did, stored once it returned. */
export type RecordOutcomeRecord = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly messageId: string;
  readonly answer: StepAnswer & { readonly confirmation: "confirmed" };
};

/**
 * The run that continues a message after the person's answers (design «Assistant loop»,
 * «Confirmar?»). The answers themselves are stored one by one through `recordAnswer` and
 * `recordOutcome`, before the model resumes.
 */
export type SaveConfirmationRecord = {
  readonly companyId: string;
  readonly ownerUserId: string;
  readonly messageId: string;
  /** The run that continues the message, at the position after its last run. */
  readonly run: SaveTurnRecord["run"];
  readonly steps: readonly StoredAssistantStep[];
  /** The end of the claim this request took; saving ends that claim only, as `releaseRequest` does. */
  readonly claimUntil: Date;
  /** The comments and citations the resumed run wrote: the assistant's, written in this message. */
  readonly contextItems?: { readonly added: readonly ContextItem[] };
};

/** A request's claim on its person's conversation (design «One request at a time per conversation»). */
export type RequestClaim = {
  readonly companyId: string;
  readonly ownerUserId: string;
  /** Europe/Lisbon calendar day (YYYY-MM-DD), used only when the person has no usage row yet. */
  readonly usageDay: string;
  readonly now: Date;
  /** When the claim expires if the request never saves or releases it, for example after a crash. */
  readonly until: Date;
};

/**
 * Private per-person conversation store (design «Data model», «Server functions»).
 * Every operation scopes strictly by (companyId, ownerUserId).
 */
export interface ConversationRepository {
  /**
   * Everything `sendMessage` needs: the usage, the summary, and every message, with the runs,
   * model messages and steps of the messages after the summary only (a covered message has no
   * runs: nothing reads their model messages, so they are not fetched or parsed), except a covered
   * message that holds an `applying` step: it keeps its runs, so the next send can settle the
   * step. One request to the database, because subrequests are limited.
   */
  load(
    companyId: string,
    ownerUserId: string,
    todayLisbon: string,
  ): Promise<LoadedConversationReadModel>;
  /**
   * What the panel draws, without the model messages, turn input, view at send and step inputs
   * that only `sendMessage` reads. One request to the database.
   */
  history(companyId: string, ownerUserId: string): Promise<ConversationHistoryReadModel>;
  /**
   * Claims the person's conversation for one request before any model call. Returns false while
   * another unexpired claim holds it, and when the person's usage belongs to another company, as
   * `releaseRequest` would not end that claim. saveTurn, saveConfirmation and releaseRequest end
   * the claim.
   */
  claimRequest(claim: RequestClaim): Promise<boolean>;
  /**
   * Whether `until` still names the person's claim: false once the lease ran out and another
   * request took the conversation, or after a release.
   */
  holdsClaim(companyId: string, ownerUserId: string, until: Date): Promise<boolean>;
  /**
   * Ends the request's own claim, the one that expires at `until`. A request that outlived its
   * claim leaves a later request's claim in place.
   */
  releaseRequest(companyId: string, ownerUserId: string, until: Date): Promise<void>;
  /**
   * Commits the turn in one write, counts the request and ends the request's claim. Every data
   * change of the person's earlier messages that still waits for an answer becomes «Não confirmada».
   */
  saveTurn(turn: SaveTurnRecord): Promise<Result<void, ConversationPositionConflict>>;
  /**
   * Stores the person's answer to one unfinished data change (`pending`, or `applying` when an
   * earlier request did not finish it) of their own message, in its own write and only while the
   * request's claim (`claimUntil`) is still its own. An `applying` answer is the intent recorded
   * before the change is written, so a request that lost its claim before then writes nothing. A
   * step already answered keeps its outcome. Returns whether the answer was stored.
   */
  recordAnswer(record: RecordAnswerRecord): Promise<boolean>;
  /**
   * Stores what the write of an `applying` change did, whoever holds the conversation by now: the
   * write happened. A step that is not `applying` keeps what it holds.
   */
  recordOutcome(record: RecordOutcomeRecord): Promise<void>;
  /**
   * Commits the run that continues a message after the answers (see `recordAnswer`) and its
   * comments and citations in one write, and ends the request's claim; it does not count a request.
   * A run already stored at that position of the message is a conflict, and so is a request whose
   * claim (`claimUntil`) is no longer the person's: nothing is stored then, and the claim that
   * replaced it stays.
   */
  saveConfirmation(
    confirmation: SaveConfirmationRecord,
  ): Promise<Result<void, ConversationPositionConflict>>;
  /**
   * Reverter: deletes the person's messages from `fromPosition` on, with their runs, steps and the
   * summary stored with any of them, and the context items that go with them, in one write. The
   * items sent with the message at `fromPosition` return to unsent, unless a discarded reply wrote
   * them; the items written in a discarded reply, and the items sent with a later message, are
   * deleted (design «Comments and citations (context)»). It never touches the daily usage count.
   */
  discardFrom(companyId: string, ownerUserId: string, fromPosition: number): Promise<void>;
  /**
   * «Nova conversa»: deletes the person's conversation, with its messages, runs, steps and summary,
   * and the items sent with its messages; the unsent items stay, and the assistant's unsent items
   * are no longer written in a reply. One write. It never touches the daily usage count.
   */
  discardConversation(companyId: string, ownerUserId: string): Promise<void>;
}
