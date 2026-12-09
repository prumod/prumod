import type { SentContextView } from "./contextView.js";
import type {
  ActionInputPayload,
  ActionKind,
  DataChangeText,
  RefusalReason,
  Step,
  StepOutcome,
} from "../../../../../shared/actions/actions.js";
import type { AssistantMode } from "./assistantMode.js";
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

/**
 * Where a data change stands: waiting for the person's answer, answered, or left without an answer
 * when the person made a new request («Não confirmada»). `applying` is a confirmed change whose
 * write may not have finished: the step holds the outcome it was planned to have, and the next
 * request that holds the conversation settles it against the data (design «Confirmar?»).
 */
export type StepConfirmation = "pending" | "applying" | "confirmed" | "cancelled" | "naoConfirmada";

/** A `DataChange` as it is stored with its step, and as the panel shows it (design «Action catalogue»). */
export type StoredDataChange = {
  readonly entity: string;
  readonly entityId: string;
  readonly field: string;
  readonly oldValue: unknown;
  readonly newValue: unknown;
  readonly label: string;
  readonly from: DataChangeText;
  readonly to: DataChangeText;
};

/** One action step recorded by GuardedTools, carrying its action kind and JSON input for storage. */
export type RecordedStep = Omit<Step, "input"> & {
  readonly kind: ActionKind;
  readonly input: ActionInputPayload;
  /** Set on a data change that waits for the person: `pending`. */
  readonly confirmation?: StepConfirmation;
  /** Set on a call a guard refused before it reached its action: it took a slot, and ran nothing. */
  readonly refusedByGuard?: true;
};

/** What the panel draws of a data change: the field, and its old and new value. */
export type DataChangeView = {
  readonly label: string;
  readonly from: DataChangeText;
  readonly to: DataChangeText;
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
  readonly confirmation?: StepConfirmation;
  readonly dataChanges?: readonly StoredDataChange[];
  /** As `RecordedStep.refusedByGuard`: a confirmation counts the actions its message ran with it. */
  readonly refusedByGuard?: true;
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

/** Client-facing summary of one recorded step. */
export type ConversationStepView = {
  readonly id: string;
  readonly action: string;
  readonly kind: ActionKind;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly effect: string;
  /** Only a data change has one. */
  readonly confirmation?: StepConfirmation;
  readonly dataChanges: readonly DataChangeView[];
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
  /** The steps of every run of the message, in order: a confirmation adds a run. */
  readonly steps: readonly ConversationStepView[];
  /** The position a confirmation of this message writes its run at. */
  readonly nextRunPosition: number;
};

/** Client-facing conversation payload returned by getConversation. */
export type ConversationView = {
  readonly messages: readonly ConversationMessageView[];
  /** The context items that went with each message, with the lotes and places they name. */
  readonly sent: readonly SentContextView[];
  readonly nextPosition: number;
  /** Position of the last message the conversation's summary covers; the panel shows «Conversa resumida» after it. */
  readonly summarizedThrough: number | null;
  /** The person's mode for the assistant's data changes. */
  readonly mode: AssistantMode;
};
