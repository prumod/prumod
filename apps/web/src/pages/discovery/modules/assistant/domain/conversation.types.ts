import type {
  ActionInputPayload,
  ActionKind,
  RefusalReason,
  Step,
  StepOutcome,
} from "../../../../../shared/actions/actions.js";
import type { DiscoverySearch } from "../../../../../shared/modules/discovery/discovery.js";

/** One tool invocation recorded in Prumod's own model-history format (never AI SDK types). */
export type AssistantToolCall = {
  readonly toolCallId: string;
  readonly toolName: string;
  readonly input: ActionInputPayload;
};

/** Provider-independent message stored with a conversation run and mapped per model call. */
export type AssistantModelMessage =
  | { readonly role: "user"; readonly content: string }
  | {
      readonly role: "assistant";
      readonly content: string;
      readonly toolCalls?: readonly AssistantToolCall[];
    }
  | {
      readonly role: "tool";
      readonly toolCallId: string;
      readonly toolName: string;
      readonly result: ActionInputPayload;
    };

/** One action step recorded by GuardedTools, carrying its action kind and JSON input for storage. */
export type RecordedStep = Omit<Step, "input"> & {
  readonly kind: ActionKind;
  readonly input: ActionInputPayload;
};

export type AssistantRunOutcome = "completed" | "awaitingConfirmation" | "unavailable";

export type StoredAssistantStep = {
  readonly id: string;
  readonly position: number;
  readonly action: string;
  readonly kind: ActionKind;
  readonly input: ActionInputPayload;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly effect: string;
};

/** A step as the panel shows it: everything but the input the model sent. */
export type StoredStepSummary = Omit<StoredAssistantStep, "input">;

export type StoredAssistantRun = {
  readonly id: string;
  readonly position: number;
  readonly modelMessages: readonly AssistantModelMessage[];
  readonly outcome: AssistantRunOutcome;
  readonly reply: string;
  readonly steps: readonly StoredAssistantStep[];
  readonly createdAt: Date;
};

export type StoredConversationMessage = {
  readonly id: string;
  readonly position: number;
  readonly kind: "request" | "comment";
  readonly text: string;
  readonly viewAtSend: DiscoverySearch;
  readonly turnInput: string;
  readonly createdAt: Date;
  readonly runs: readonly StoredAssistantRun[];
};

/** A run as the panel shows it: no model messages. */
export type HistoryRun = Omit<StoredAssistantRun, "modelMessages" | "steps"> & {
  readonly steps: readonly StoredStepSummary[];
};

/** A message as the panel shows it: no turn input and no view at send. */
export type HistoryMessage = Omit<
  StoredConversationMessage,
  "viewAtSend" | "turnInput" | "runs"
> & {
  readonly runs: readonly HistoryRun[];
};

/** What `getConversation` reads: the messages the panel draws, in position order. */
export type ConversationHistory = {
  readonly messages: readonly HistoryMessage[];
  /** Position of the last message the conversation's summary covers, or null without a summary. */
  readonly summarizedThrough: number | null;
  readonly nextPosition: number;
};

export type ConversationUsage = {
  /** YYYY-MM-DD in Europe/Lisbon. */
  readonly day: string;
  readonly requests: number;
};

/**
 * The summary of the older part of a conversation (design «Model input», Compaction). It is
 * stored with the last message it covers, so it covers every message up to that position.
 */
export type StoredConversationSummary = {
  readonly messageId: string;
  readonly throughPosition: number;
  readonly text: string;
};

export type LoadedConversation = {
  readonly conversationId: string | null;
  /** Every message; those the summary covers have no runs. */
  readonly messages: readonly StoredConversationMessage[];
  /** Null before a compaction, and after Reverter or «Nova conversa» deleted the covered message. */
  readonly summary: StoredConversationSummary | null;
  readonly nextPosition: number;
  readonly usage: ConversationUsage;
};

/** Thrown when a concurrent request writes the same message position in a conversation. */
export class ConversationPositionConflictError extends Error {
  constructor(message = "A conversa foi atualizada por outro pedido.") {
    super(message);
    this.name = "ConversationPositionConflictError";
  }
}

/** Client-facing summary of one recorded step. */
export type ConversationStepView = {
  readonly id: string;
  readonly action: string;
  readonly kind: ActionKind;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly effect: string;
};

/** Client-facing summary of one message and its latest assistant reply. */
export type ConversationMessageView = {
  readonly id: string;
  readonly position: number;
  readonly kind: "request" | "comment";
  readonly text: string;
  readonly createdAt: string;
  readonly reply: string;
  readonly outcome: AssistantRunOutcome;
  readonly steps: readonly ConversationStepView[];
};

/** Client-facing conversation payload returned by getConversation. */
export type ConversationView = {
  readonly messages: readonly ConversationMessageView[];
  readonly nextPosition: number;
  /** Position of the last message the conversation's summary covers; the panel shows «Conversa resumida» after it. */
  readonly summarizedThrough: number | null;
};
