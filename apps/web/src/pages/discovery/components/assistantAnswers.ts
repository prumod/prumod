import type { ConversationMessageView } from "../modules/assistant/assistant.js";

/**
 * The messages as they stand once the person made a new request: a data change that still waited
 * for an answer is «Não confirmada», as the server stores it with the new turn.
 */
export function supersededPending(
  messages: readonly ConversationMessageView[],
): readonly ConversationMessageView[] {
  const hasPending = messages.some((message) =>
    message.steps.some((step) => step.confirmation === "pending"),
  );

  if (!hasPending) return messages;

  return messages.map((message) => ({
    ...message,
    steps: message.steps.map((step) =>
      step.confirmation === "pending" ? { ...step, confirmation: "naoConfirmada" as const } : step,
    ),
  }));
}

/**
 * What a confirmation sends: the answer to each pending step of this message, in order. An answer
 * kept for a step of another message is not sent, because the server refuses a call that does not
 * answer exactly the pending changes of the last message.
 */
export function answersToSend(
  message: ConversationMessageView,
  answers: ReadonlyMap<string, boolean>,
) {
  return message.steps
    .filter((step) => step.confirmation === "pending" && answers.has(step.id))
    .map((step) => ({ stepId: step.id, confirmed: answers.get(step.id) === true }));
}
