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

export type AssistantToolCall = {
  readonly toolCallId: string;
  readonly toolName: string;
  readonly input: ActionInputPayload;
};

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

export type StepConfirmation = "pending" | "applying" | "confirmed" | "cancelled" | "naoConfirmada";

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

export type RecordedStep = Omit<Step, "input"> & {
  readonly kind: ActionKind;
  readonly input: ActionInputPayload;
  readonly confirmation?: StepConfirmation;
  readonly refusedByGuard?: true;
};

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
  readonly refusedByGuard?: true;
};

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

export type HistoryRun = Omit<StoredAssistantRun, "modelMessages" | "steps"> & {
  readonly steps: readonly StoredStepSummary[];
};

export type HistoryMessage = Omit<
  StoredConversationMessage,
  "viewAtSend" | "turnInput" | "runs"
> & {
  readonly runs: readonly HistoryRun[];
};

export type ConversationUsage = {
  readonly day: string;
  readonly requests: number;
};

export type StoredConversationSummary = {
  readonly messageId: string;
  readonly throughPosition: number;
  readonly text: string;
};

export type ConversationStepView = {
  readonly id: string;
  readonly action: string;
  readonly kind: ActionKind;
  readonly outcome: StepOutcome;
  readonly reason?: RefusalReason;
  readonly effect: string;
  readonly confirmation?: StepConfirmation;
  readonly dataChanges: readonly DataChangeView[];
};

export type ConversationMessageView = {
  readonly id: string;
  readonly position: number;
  readonly kind: "request" | "comment";
  readonly text: string;
  readonly createdAt: string;
  readonly reply: string;
  readonly outcome: AssistantRunOutcome;
  readonly steps: readonly ConversationStepView[];
  readonly nextRunPosition: number;
};

export type ConversationView = {
  readonly messages: readonly ConversationMessageView[];
  readonly sent: readonly SentContextView[];
  readonly nextPosition: number;
  readonly summarizedThrough: number | null;
  readonly mode: AssistantMode;
};
