import type { ActionInputPayload } from "../../../../../shared/actions/actions.js";
import type {
  AssistantModelMessage,
  RecordedStep,
  StoredAssistantStep,
} from "../domain/conversation.js";
import { storedDataChangesOf } from "./storedDataChanges.js";

type ContentActionName = "comment" | "cite";

const CONTENT_FIELDS: Readonly<Record<ContentActionName, readonly string[]>> = {
  comment: ["text"],
  cite: ["excerpt", "note"],
};

function isContentAction(toolName: string): toolName is ContentActionName {
  return toolName === "comment" || toolName === "cite";
}

export function storedInput(toolName: string, input: ActionInputPayload): ActionInputPayload {
  const contentFields = isContentAction(toolName) ? CONTENT_FIELDS[toolName] : undefined;

  if (contentFields === undefined) return input;

  return Object.fromEntries(
    Object.entries(input).filter(([field]) => !contentFields.includes(field)),
  );
}

export function storedModelMessages(
  messages: readonly AssistantModelMessage[],
): AssistantModelMessage[] {
  return messages.map((message) =>
    message.role === "assistant" && message.toolCalls !== undefined
      ? {
          ...message,
          toolCalls: message.toolCalls.map((call) => ({
            ...call,
            input: storedInput(call.toolName, call.input),
          })),
        }
      : message,
  );
}

export function storedSteps(steps: readonly RecordedStep[]): RecordedStep[] {
  return steps.map((step) => ({ ...step, input: storedInput(step.action, step.input) }));
}

export function storedAssistantSteps(steps: readonly RecordedStep[]): StoredAssistantStep[] {
  return steps.map((step, index) => ({
    id: crypto.randomUUID(),
    position: index + 1,
    action: step.action,
    kind: step.kind,
    input: step.input,
    outcome: step.outcome,
    reason: step.reason,
    effect: step.effect,
    confirmation: step.confirmation,
    dataChanges: storedDataChangesOf(step.dataChanges),
    refusedByGuard: step.refusedByGuard,
  }));
}
