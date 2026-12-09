import { DiscoveryView, type Screen } from "../../../shared/modules/discovery/discovery.js";
import type { ConversationMessageView } from "../modules/assistant/assistant.js";

/**
 * Whether a reply has something to show on the discovery page, which is where the panel lives: a
 * view other than the one the request sent, or the company's screen. «descoberta» is the screen
 * the person is on, so it changes nothing.
 */
export function changesWhatIsShown(
  result: { readonly view: DiscoveryView; readonly screen: Screen | null },
  sent: DiscoveryView,
): boolean {
  return !DiscoveryView.same(result.view, sent) || result.screen === "empresa";
}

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
