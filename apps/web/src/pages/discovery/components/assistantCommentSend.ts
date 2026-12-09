import type { Result } from "@prumod/shared/model";
import type { QueryClient } from "@tanstack/react-query";
import {
  DiscoveryView,
  viewDtoOf,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import { getConversation } from "../modules/assistant/useCases/getConversation/getConversation.controller.js";
import { sendMessage } from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import {
  dataKeysOf,
  shownByCommentReply,
  staleAfterFailedRequest,
  staleAfterSend,
  type CommentNotSent,
} from "./assistantAnswers.js";
import { contextQueryKey } from "./context/contextList.js";

/** The lotes or the places a comment is about: one kind, by id. */
export type CommentTargets = { readonly loteIds: string[] } | { readonly placeIds: string[] };

/**
 * Sends one comment to the assistant on its own, as «Enviar ao assistente» asks (story 30a): the
 * comment is the message, so the other unsent comments and citations stay unsent. The conversation
 * and the unsent list are read again afterwards. Returns the view and the screen the reply ended
 * with, which the page shows as a request's reply does, or the server's sentence when the
 * assistant did not take the comment.
 */
export async function sendCommentToAssistant(
  queryClient: QueryClient,
  view: DiscoveryView,
  comment: CommentTargets & { readonly text: string },
): Promise<
  Result<{ readonly view: DiscoveryView; readonly screen: Screen | null }, CommentNotSent>
> {
  const conversation = await queryClient.fetchQuery({
    queryKey: ["assistantConversation"],
    queryFn: () => getConversation(),
  });

  const invalidate = (keys: readonly (readonly unknown[])[]) =>
    Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

  // A request the server refused may still have settled an earlier change first, so a failure makes
  // the page's data stale as well (review E2, findings 1 and 2).
  const reply = await sendMessage({
    data: { comment, view: viewDtoOf(view), position: conversation.nextPosition },
  }).catch(async (error: Error | Response) => {
    await invalidate(staleAfterFailedRequest());

    throw error;
  });

  await invalidate([
    ["assistantConversation"],
    contextQueryKey,
    ...dataKeysOf(staleAfterSend(reply)),
  ]);

  return shownByCommentReply(reply);
}
