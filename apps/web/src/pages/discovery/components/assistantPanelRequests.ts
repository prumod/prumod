import type { QueryClient } from "@tanstack/react-query";
import { viewDtoOf } from "../../../shared/modules/discovery/discovery.js";
import type { ConversationView } from "../modules/assistant/assistant.js";
import { confirmChanges } from "../modules/assistant/useCases/confirmChanges/confirmChanges.controller.js";
import { newConversation } from "../modules/assistant/useCases/newConversation/newConversation.controller.js";
import { revert } from "../modules/assistant/useCases/revert/revert.controller.js";
import { sendMessage } from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import {
  answersToSend,
  dataKeysOf,
  staleAfterConfirm,
  staleAfterFailedRequest,
  staleAfterSend,
  supersededPending,
} from "./assistantAnswers.js";
import { contextQueryKey } from "./context/contextList.js";
import type { AssistantPanelRequests } from "./assistantPanelMachine.js";

const conversationKey = ["assistantConversation"];

/** The panel's server calls, each keeping the query cache in step with what the server kept. */
export function assistantPanelRequests(queryClient: QueryClient): AssistantPanelRequests {
  function invalidate(keys: readonly (readonly unknown[])[]) {
    for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
  }

  // Both reads of the conversation: the next position, and the context the page offers.
  function refreshConversation() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: contextQueryKey }),
      queryClient.invalidateQueries({ queryKey: conversationKey }),
    ]);
  }

  return {
    async send(request) {
      try {
        const response = await sendMessage({
          data: {
            text: request.text,
            itemIds: [...request.itemIds],
            view: viewDtoOf(request.sent),
            position: request.position,
          },
        });

        if (request.demo) return response;

        // A request that settled an earlier change may have changed the data the page shows, even
        // when it then refused the message.
        invalidate(dataKeysOf(staleAfterSend(response)));

        if (response.kind === "replied")
          queryClient.setQueryData<ConversationView>(conversationKey, (previous) => ({
            messages: [...supersededPending(previous?.messages ?? []), response.message],
            sent: previous?.sent ?? [],
            nextPosition: response.nextPosition,
            summarizedThrough: response.summarizedThrough,
            mode: previous?.mode ?? "confirm",
          }));

        return response;
      } catch (error) {
        // A refused send may have settled an earlier change first: the page shows what the server kept.
        if (!request.demo) invalidate(dataKeysOf(staleAfterFailedRequest()));

        throw error;
      } finally {
        // The reply's cache entry does not carry the items the request sent with it, so the
        // server's copy of the unsent list and of the conversation is read again.
        if (!request.demo) invalidate([contextQueryKey, conversationKey]);
      }
    },

    async confirm(request) {
      try {
        const response = await confirmChanges({
          data: {
            answers: answersToSend(request.message, request.answers),
            view: viewDtoOf(request.sent),
            position: request.message.nextRunPosition,
          },
        });

        // A confirmed change alters what the page shows, and the resumed request may write comments
        // and citations: the queries it makes stale are read again.
        invalidate(staleAfterConfirm(response.message));

        queryClient.setQueryData<ConversationView>(conversationKey, (previous) => ({
          messages: (previous?.messages ?? []).map((each) =>
            each.id === response.message.id ? response.message : each,
          ),
          sent: previous?.sent ?? [],
          nextPosition: response.nextPosition,
          summarizedThrough: response.summarizedThrough,
          mode: previous?.mode ?? "confirm",
        }));

        return response;
      } catch (error) {
        invalidate(staleAfterFailedRequest());

        throw error;
      }
    },

    // Resolves once the conversation is read again, so the panel stays busy until it is fresh.
    async revert(position) {
      try {
        const reverted = await revert({ data: { position } });

        await refreshConversation();

        return reverted;
      } catch (error) {
        void refreshConversation();

        throw error;
      }
    },

    async start() {
      try {
        await newConversation();

        queryClient.setQueryData<ConversationView>(conversationKey, (previous) => ({
          messages: [],
          sent: [],
          nextPosition: 1,
          summarizedThrough: null,
          mode: previous?.mode ?? "confirm",
        }));

        await refreshConversation();
      } catch (error) {
        void refreshConversation();

        throw error;
      }
    },
  };
}
