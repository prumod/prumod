import type { QueryClient } from "@tanstack/react-query";
import {
  DiscoveryView,
  viewDtoOf,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import { getConversation } from "../modules/assistant/useCases/getConversation/getConversation.controller.js";
import { sendMessage } from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import { shownByReply } from "./assistantAnswers.js";
import { contextQueryKey } from "./context/contextList.js";

/** The lotes or the places a comment is about: one kind, by id. */
export type CommentTargets = { readonly loteIds: string[] } | { readonly placeIds: string[] };

/**
 * Sends one comment to the assistant on its own, as «Enviar ao assistente» asks (story 30a): the
 * comment is the message, so the other unsent comments and citations stay unsent. The conversation
 * and the unsent list are read again afterwards. Returns the view and the screen the reply ended
 * with, which the page shows as a request's reply does.
 */
export async function sendCommentToAssistant(
  queryClient: QueryClient,
  view: DiscoveryView,
  comment: CommentTargets & { readonly text: string },
): Promise<{ readonly view: DiscoveryView; readonly screen: Screen | null }> {
  const conversation = await queryClient.fetchQuery({
    queryKey: ["assistantConversation"],
    queryFn: () => getConversation(),
  });

  const reply = await sendMessage({
    data: { comment, view: viewDtoOf(view), position: conversation.nextPosition },
  });

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["assistantConversation"] }),
    queryClient.invalidateQueries({ queryKey: contextQueryKey }),
  ]);

  if (reply.kind !== "replied") throw new Error(reply.message);

  return shownByReply(reply);
}
