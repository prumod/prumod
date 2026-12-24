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

export function changesWhatIsShown(
  result: { readonly view: DiscoveryView; readonly screen: Screen | null },
  sent: DiscoveryView,
): boolean {
  return !DiscoveryView.same(result.view, sent) || result.screen === "empresa";
}

type ShownView = { readonly view: DiscoveryView; readonly screen: Screen | null };

export function shownByReply(reply: {
  readonly view: DiscoveryViewDto;
  readonly screen: Screen | null;
}): ShownView {
  return { view: DiscoveryView.of(reply.view.search, reply.view.selection), screen: reply.screen };
}

export class CommentNotSent extends Exception("CommentNotSent")<{ message: string }> {
  constructor(message: string) {
    super({ message });
  }
}

type CommentReply =
  | { readonly kind: "replied"; readonly view: DiscoveryViewDto; readonly screen: Screen | null }
  | { readonly kind: "refused" | "unavailable"; readonly message: string };

export function shownByCommentReply(reply: CommentReply): Result<ShownView, CommentNotSent> {
  if (reply.kind !== "replied") return err(new CommentNotSent(reply.message));

  return ok(shownByReply(reply));
}

export function commentReplyToShow(
  result: { readonly view: DiscoveryView; readonly screen: Screen | null },
  sent: DiscoveryView,
  live: DiscoveryView,
): { readonly view: DiscoveryView; readonly screen: Screen | null } | null {
  return changesWhatIsShown(result, sent) && DiscoveryView.same(live, sent) ? result : null;
}

const DATA_QUERY_KEYS = ["listLotes", "getConcurso", "getComparison", "companyProfile"] as const;

function dataQueryKeys(): readonly (readonly unknown[])[] {
  return [...DATA_QUERY_KEYS.map((key) => [key]), ["assistantConversation"]];
}

export function staleAfterConfirm(message: {
  readonly steps: readonly { readonly kind: string; readonly outcome: string }[];
}): readonly (readonly unknown[])[] {
  const applied = message.steps.some((step) => step.kind === "data" && step.outcome === "applied");

  return [...(applied ? dataQueryKeys() : []), contextQueryKey];
}

export function staleAfterSend(
  reply:
    | { readonly kind: "replied"; readonly changedData: boolean }
    | { readonly kind: "refused" | "unavailable" },
): readonly (readonly unknown[])[] {
  if (reply.kind !== "replied") return staleAfterFailedRequest();

  return reply.changedData ? dataQueryKeys() : [];
}

export function dataKeysOf(keys: readonly (readonly unknown[])[]): readonly (readonly unknown[])[] {
  return keys.filter(([name]) => DATA_QUERY_KEYS.some((key) => key === name));
}

export function staleAfterFailedRequest(): readonly (readonly unknown[])[] {
  return [...DATA_QUERY_KEYS.map((key) => [key]), ["assistantConversation"], contextQueryKey];
}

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

export function tooManyItemsRefusal(count: number): string | null {
  return count > MAX_ATTACHED_ITEMS ? TOO_MANY_ATTACHED_ITEMS : null;
}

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

export function answersToSend(
  message: ConversationMessageView,
  answers: ReadonlyMap<string, boolean>,
) {
  return message.steps
    .filter((step) => step.confirmation === "pending" && answers.has(step.id))
    .map((step) => ({ stepId: step.id, confirmed: answers.get(step.id) === true }));
}
