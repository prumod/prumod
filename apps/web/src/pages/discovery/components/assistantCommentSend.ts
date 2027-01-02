import type { Result } from "@prumod/shared/model";
import type { QueryClient } from "@tanstack/react-query";
import {
  DiscoveryView,
  viewDtoOf,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import { fetchGetConversation } from "../modules/assistant/useCases/getConversation/getConversation.controller.js";
import { sendMessage } from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import {
  dataKeysOf,
  shownByCommentReply,
  staleAfterFailedRequest,
  staleAfterSend,
  type CommentNotSent,
} from "./assistantAnswers.js";
import { contextQueryKey } from "./context/contextList.js";

export type CommentTargets = { readonly loteIds: string[] } | { readonly placeIds: string[] };

export async function sendCommentToAssistant(
  queryClient: QueryClient,
  view: DiscoveryView,
  comment: CommentTargets & { readonly text: string },
): Promise<
  Result<{ readonly view: DiscoveryView; readonly screen: Screen | null }, CommentNotSent>
> {
  const conversation = await queryClient.fetchQuery({
    queryKey: ["assistantConversation"],
    queryFn: () => fetchGetConversation(),
  });

  const invalidate = (keys: readonly (readonly unknown[])[]) =>
    Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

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
