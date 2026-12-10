import { err, Exception, ok, type Result } from "@prumod/shared/model";
import {
  DiscoveryView,
  type DiscoveryViewDto,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import {
  MAX_ATTACHED_ITEMS,
  TOO_MANY_ATTACHED_ITEMS,
  type ConversationMessageView,
} from "../modules/assistant/assistant.js";
import { contextQueryKey } from "./context/contextList.js";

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

/** The view and the screen the page shows. */
type ShownView = { readonly view: DiscoveryView; readonly screen: Screen | null };

/** The view and the screen a reply ends with, as the page shows them. */
export function shownByReply(reply: {
  readonly view: DiscoveryViewDto;
  readonly screen: Screen | null;
}): ShownView {
  return { view: DiscoveryView.of(reply.view.search, reply.view.selection), screen: reply.screen };
}

/** A comment the assistant did not take: its message is the sentence the server gives the person. */
export class CommentNotSent extends Exception("CommentNotSent")<{ message: string }> {
  constructor(message: string) {
    super({ message });
  }
}

/** The server's answer to a comment sent on its own: the reply, or the refusal with its sentence. */
type CommentReply =
  | { readonly kind: "replied"; readonly view: DiscoveryViewDto; readonly screen: Screen | null }
  | { readonly kind: "refused" | "unavailable"; readonly message: string };

/**
 * The view and the screen that a comment's reply shows. A refused or unavailable comment returns
 * `CommentNotSent` with the server's sentence, so the person reads the same message as a request's.
 */
export function shownByCommentReply(reply: CommentReply): Result<ShownView, CommentNotSent> {
  if (reply.kind !== "replied") return err(new CommentNotSent(reply.message));

  return ok(shownByReply(reply));
}

/**
 * The reply a comment sent on its own shows on the page: the reply's view and screen, when they
 * change what is shown and the person still shows the view the comment was sent with (`live`).
 * Otherwise nothing is shown, and the reply stays in the conversation.
 */
export function commentReplyToShow(
  result: { readonly view: DiscoveryView; readonly screen: Screen | null },
  sent: DiscoveryView,
  live: DiscoveryView,
): { readonly view: DiscoveryView; readonly screen: Screen | null } | null {
  return changesWhatIsShown(result, sent) && DiscoveryView.same(live, sent) ? result : null;
}

const DATA_QUERY_KEYS = ["listLotes", "getConcurso", "getComparison", "companyProfile"] as const;

/** The page's data, and the conversation that shows it: stale once the data may have changed. */
function dataQueryKeys(): readonly (readonly unknown[])[] {
  return [...DATA_QUERY_KEYS.map((key) => [key]), ["assistantConversation"]];
}

/**
 * The queries a confirmation makes stale: the page's data and the conversation when a data change
 * applied (the company's profile and radius, a lote's categoria, a consulta or comparison open; the
 * conversation's sent items show that data), and always the unsent list, because the request the
 * confirmation continues may write comments and citations.
 */
export function staleAfterConfirm(message: {
  readonly steps: readonly { readonly kind: string; readonly outcome: string }[];
}): readonly (readonly unknown[])[] {
  const applied = message.steps.some((step) => step.kind === "data" && step.outcome === "applied");

  return [...(applied ? dataQueryKeys() : []), contextQueryKey];
}

/**
 * The queries a send makes stale. A reply that settled an earlier change may have changed the data
 * the page shows, as a confirmation does (review E, finding 3); a reply that settled none makes none
 * stale. A request the server refused or could not serve may still have settled an earlier change
 * before it did, so it makes all of them stale (review E2, finding 2).
 */
export function staleAfterSend(
  reply:
    | { readonly kind: "replied"; readonly changedData: boolean }
    | { readonly kind: "refused" | "unavailable" },
): readonly (readonly unknown[])[] {
  if (reply.kind !== "replied") return staleAfterFailedRequest();

  return reply.changedData ? dataQueryKeys() : [];
}

/**
 * Only the page's data among some stale queries: a caller that reads the conversation and the
 * unsent list again on its own asks for these alone, so nothing is read twice (review E2, finding 4).
 */
export function dataKeysOf(keys: readonly (readonly unknown[])[]): readonly (readonly unknown[])[] {
  return keys.filter(([name]) => DATA_QUERY_KEYS.some((key) => key === name));
}

/**
 * The queries a confirmation or a send that did not come back as a reply makes stale: all of them,
 * because the server may have applied some of its changes, or settled an earlier one, before it
 * refused the request or the page got the error (review E2, finding 2).
 */
export function staleAfterFailedRequest(): readonly (readonly unknown[])[] {
  return [...DATA_QUERY_KEYS.map((key) => [key]), ["assistantConversation"], contextQueryKey];
}

/**
 * The unsent items a request sends with it: every citation, and each comment with text (a comment
 * without text is not context yet, PRD story 32). Undefined until the list has loaded, so a request
 * never goes without the items the person sees.
 */
export function attachedItemIds(
  context:
    | {
        readonly items: readonly {
          readonly id: string;
          readonly kind: string;
          readonly text: string;
        }[];
      }
    | undefined,
): readonly string[] | undefined {
  return context?.items
    .filter((item) => item.kind === "citation" || item.text.trim() !== "")
    .map((item) => item.id);
}

/**
 * The sentence that refuses a request before it is sent, when the list holds more unsent items than
 * one request attaches; null when the request may be sent.
 */
export function tooManyItemsRefusal(count: number): string | null {
  return count > MAX_ATTACHED_ITEMS ? TOO_MANY_ATTACHED_ITEMS : null;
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
