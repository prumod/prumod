import type { ActionInputPayload } from "../../../../../shared/actions/actions.js";
import type { AssistantModelMessage, RecordedStep } from "../domain/conversation.js";

/**
 * The fields of each context action's input that hold what the person has not sent: a comment's
 * text, a citation's excerpt and its note (design «History stored as sent», #200).
 */
/** The context actions whose input holds what the person has not sent. */
type ContentActionName = "comment" | "cite";

const CONTENT_FIELDS: Readonly<Record<ContentActionName, readonly string[]>> = {
  comment: ["text"],
  cite: ["excerpt", "note"],
};

function isContentAction(toolName: string): toolName is ContentActionName {
  return toolName === "comment" || toolName === "cite";
}

/**
 * The input of a call as the history keeps it. A context action keeps its references and loses its
 * content, so an item the person never sends, edits or deletes cannot reach a later turn or a
 * compaction. The text reaches the model only with the turn it was sent in.
 */
export function storedInput(toolName: string, input: ActionInputPayload): ActionInputPayload {
  const contentFields = isContentAction(toolName) ? CONTENT_FIELDS[toolName] : undefined;

  if (contentFields === undefined) return input;

  return Object.fromEntries(
    Object.entries(input).filter(([field]) => !contentFields.includes(field)),
  );
}

/** The messages of a run as stored: each tool call with the input the history keeps. */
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

/** The steps of a run as stored: each step with the input the history keeps. */
export function storedSteps(steps: readonly RecordedStep[]): RecordedStep[] {
  return steps.map((step) => ({ ...step, input: storedInput(step.action, step.input) }));
}
