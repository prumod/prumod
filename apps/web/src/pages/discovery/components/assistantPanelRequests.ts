import type { QueryClient } from "@tanstack/react-query";
import {
  DiscoveryView,
  viewDtoOf,
  type DiscoveryViewDto,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import type { ConversationMessageView, ConversationView } from "../modules/assistant/assistant.js";
import { confirmChanges } from "../modules/assistant/useCases/confirmChanges/confirmChanges.controller.js";
import { newConversation } from "../modules/assistant/useCases/newConversation/newConversation.controller.js";
import { revert } from "../modules/assistant/useCases/revert/revert.controller.js";
import {
  sendMessage,
  type SendMessageOutputDto,
} from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import {
  answersToSend,
  dataKeysOf,
  staleAfterConfirm,
  staleAfterFailedRequest,
  staleAfterSend,
  supersededPending,
} from "./assistantAnswers.js";
import { contextQueryKey } from "./context/contextList.js";

export type SendRequestInput = {
  readonly text: string;
  readonly position: number;
  readonly sent: DiscoveryView;
  readonly itemIds: readonly string[];
};

export type ConfirmRequestInput = {
  readonly answers: ReadonlyMap<string, boolean>;
  readonly message: ConversationMessageView;
  readonly sent: DiscoveryView;
};

export type ConfirmRequestOutput = {
  readonly message: ConversationMessageView;
  readonly view: DiscoveryViewDto;
  readonly screen: Screen | null;
  readonly nextPosition: number;
  readonly summarizedThrough: number | null;
};

export type RevertRequestInput = {
  readonly position: number;
};

export type RevertRequestOutput = {
  readonly text: string;
};

export type AssistantPanelRequests = {
  readonly send: (input: SendRequestInput) => Promise<SendMessageOutputDto>;
  readonly confirm: (input: ConfirmRequestInput) => Promise<ConfirmRequestOutput>;
  readonly revert: (input: RevertRequestInput) => Promise<RevertRequestOutput>;
  readonly start: () => Promise<void>;
};

const CONVERSATION_QUERY_KEY = ["assistantConversation"] as const;

function invalidateAll(queryClient: QueryClient, keys: readonly (readonly unknown[])[]) {
  for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
}

function refreshConversation(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: contextQueryKey }),
    queryClient.invalidateQueries({ queryKey: CONVERSATION_QUERY_KEY }),
  ]);
}

export function createAssistantPanelRequests(
  queryClient: QueryClient,
  demo: boolean,
): AssistantPanelRequests {
  return {
    send: async (input) => {
      try {
        const response = await sendMessage({
          data: {
            text: input.text,
            itemIds: [...input.itemIds],
            view: viewDtoOf(input.sent),
            position: input.position,
          },
        });

        if (!demo) {
          invalidateAll(queryClient, dataKeysOf(staleAfterSend(response)));

          if (response.kind === "replied") {
            queryClient.setQueryData<ConversationView>(CONVERSATION_QUERY_KEY, (previous) => ({
              messages: [...supersededPending(previous?.messages ?? []), response.message],
              sent: previous?.sent ?? [],
              nextPosition: response.nextPosition,
              summarizedThrough: response.summarizedThrough,
              mode: previous?.mode ?? "confirm",
            }));
          }

          void refreshConversation(queryClient);
        }

        return response;
      } catch (error) {
        if (!demo) {
          invalidateAll(queryClient, dataKeysOf(staleAfterFailedRequest()));
          void refreshConversation(queryClient);
        }

        throw error;
      }
    },

    confirm: async (input) => {
      try {
        const response = await confirmChanges({
          data: {
            answers: answersToSend(input.message, input.answers),
            view: viewDtoOf(input.sent),
            position: input.message.nextRunPosition,
          },
        });

        invalidateAll(queryClient, staleAfterConfirm(response.message));
        queryClient.setQueryData<ConversationView>(CONVERSATION_QUERY_KEY, (previous) => ({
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
        invalidateAll(queryClient, staleAfterFailedRequest());

        throw error;
      }
    },

    revert: async (input) => {
      try {
        const response = await revert({ data: { position: input.position } });

        await refreshConversation(queryClient);

        return response;
      } catch (error) {
        void refreshConversation(queryClient);

        throw error;
      }
    },

    start: async () => {
      try {
        await newConversation();
        queryClient.setQueryData<ConversationView>(CONVERSATION_QUERY_KEY, (previous) => ({
          messages: [],
          sent: [],
          nextPosition: 1,
          summarizedThrough: null,
          mode: previous?.mode ?? "confirm",
        }));
        await refreshConversation(queryClient);
      } catch (error) {
        void refreshConversation(queryClient);

        throw error;
      }
    },
  };
}
