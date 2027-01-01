import { createAsyncLogic, setup, types } from "xstate";
import {
  DiscoveryView,
  type DiscoveryViewDto,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import type { CommentItemView, ConversationMessageView } from "../modules/assistant/assistant.js";
import { changesWhatIsShown, shownByReply, tooManyItemsRefusal } from "./assistantAnswers.js";
import type {
  AssistantPanelRequests,
  ConfirmRequestInput,
  RevertRequestInput,
  SendRequestInput,
} from "./assistantPanelRequests.js";

export type AssistantViewChange = {
  readonly view: DiscoveryView;
  readonly screen: Screen | null;
};

export type Asking =
  | { readonly kind: "revert"; readonly message: ConversationMessageView }
  | { readonly kind: "new" };

export type AssistantPanelContext = {
  readonly demo: boolean;
  readonly view: DiscoveryView;
  readonly draft: string;
  readonly pendingText: string | null;
  readonly notice: string | null;
  readonly answers: ReadonlyMap<string, boolean>;
  readonly opened: CommentItemView | null;
  readonly asking: Asking | null;
  readonly offered: AssistantViewChange | null;
  readonly demoMessages: readonly ConversationMessageView[];
};

export type AssistantPanelMachineInput = {
  readonly demo: boolean;
  readonly view: DiscoveryView;
};

type EmittedShow = {
  readonly type: "show";
  readonly result: AssistantViewChange;
};

const CONFLICT_NOTICE = "A conversa foi atualizada por outro pedido. Tente novamente.";

function resolveReplyView(
  reply: { readonly view: DiscoveryViewDto; readonly screen: Screen | null },
  sent: DiscoveryView,
  current: DiscoveryView,
  emit: (event: EmittedShow) => void,
): AssistantViewChange | null {
  const result = shownByReply(reply);

  if (!changesWhatIsShown(result, sent)) return null;

  if (DiscoveryView.same(current, sent)) {
    emit({ type: "show", result });

    return null;
  }

  return result;
}

export function createAssistantPanelMachine(requests: AssistantPanelRequests) {
  return setup({
    schemas: {
      input: types<AssistantPanelMachineInput>(),
      context: types<AssistantPanelContext>(),
      emitted: {
        show: types<{ readonly result: AssistantViewChange }>(),
      },
      events: {
        "view.change": types<{ readonly view: DiscoveryView }>(),
        "draft.change": types<{ readonly value: string }>(),
        submit: types<{
          readonly text: string;
          readonly position: number;
          readonly itemIds: readonly string[] | undefined;
        }>(),
        answer: types<{
          readonly message: ConversationMessageView;
          readonly stepId: string;
          readonly confirmed: boolean;
        }>(),
        "revert.ask": types<{ readonly message: ConversationMessageView }>(),
        "new.ask": types<Record<string, never>>(),
        "asking.confirm": types<Record<string, never>>(),
        "asking.cancel": types<Record<string, never>>(),
        "comment.open": types<{ readonly comment: CommentItemView }>(),
        "comment.close": types<Record<string, never>>(),
        "offer.take": types<Record<string, never>>(),
        "demo.reset": types<Record<string, never>>(),
      },
    },
    states: {
      idle: {},
      sending: {
        schemas: {
          input: types<SendRequestInput>(),
        },
      },
      confirming: {
        schemas: {
          input: types<ConfirmRequestInput>(),
        },
      },
      reverting: {
        schemas: {
          input: types<RevertRequestInput>(),
        },
      },
      starting: {},
    },
    actors: {
      send: createAsyncLogic({
        run: ({ input }: { readonly input: SendRequestInput }) => requests.send(input),
      }),
      confirm: createAsyncLogic({
        run: ({ input }: { readonly input: ConfirmRequestInput }) => requests.confirm(input),
      }),
      revert: createAsyncLogic({
        run: ({ input }: { readonly input: RevertRequestInput }) => requests.revert(input),
      }),
      start: createAsyncLogic({
        run: () => requests.start(),
      }),
    },
  }).createMachine({
    id: "assistantPanel",
    initial: "idle",
    context: ({ input }) => ({
      demo: input.demo,
      view: input.view,
      draft: "",
      pendingText: null,
      notice: null,
      answers: new Map(),
      opened: null,
      asking: null,
      offered: null,
      demoMessages: [],
    }),
    on: {
      "view.change": ({ event }) => ({
        context: { view: event.view },
      }),
      "comment.open": ({ event }) => ({
        context: { opened: event.comment },
      }),
      "comment.close": () => ({
        context: { opened: null },
      }),
      "offer.take": ({ context }, enq) => {
        if (context.offered === null) return;

        enq.emit({ type: "show", result: context.offered });

        return { context: { offered: null } };
      },
      "asking.cancel": () => ({
        context: { asking: null },
      }),
    },
    states: {
      idle: {
        on: {
          "draft.change": ({ context, event }) => ({
            context: {
              draft: event.value,
              notice: context.notice !== null ? null : context.notice,
            },
          }),
          submit: ({ context, event }) => {
            const trimmed = event.text.trim();

            if (trimmed.length === 0) {
              return { context: { notice: "Escreva um pedido antes de enviar." } };
            }

            if (event.itemIds === undefined) {
              return { context: { notice: "O contexto ainda não carregou. Tente de novo." } };
            }

            const refusal = tooManyItemsRefusal(event.itemIds.length);

            if (refusal !== null) {
              return { context: { notice: refusal } };
            }

            return {
              target: "sending",
              input: {
                text: trimmed,
                position: event.position,
                sent: context.view,
                itemIds: event.itemIds,
              },
              context: {
                notice: null,
                offered: null,
                asking: null,
                draft: "",
                pendingText: trimmed,
              },
            };
          },
          answer: ({ context, event }) => {
            const next = new Map(context.answers).set(event.stepId, event.confirmed);
            const pending = event.message.steps.filter((step) => step.confirmation === "pending");

            if (pending.every((step) => next.has(step.id))) {
              return {
                target: "confirming",
                input: {
                  answers: next,
                  message: event.message,
                  sent: context.view,
                },
                context: {
                  answers: next,
                  asking: null,
                  notice: null,
                },
              };
            }

            return { context: { answers: next } };
          },
          "revert.ask": ({ event }) => ({
            context: { asking: { kind: "revert", message: event.message } },
          }),
          "new.ask": () => ({
            context: { asking: { kind: "new" } },
          }),
          "asking.confirm": ({ context }) => {
            if (context.asking === null) return;

            if (context.asking.kind === "revert") {
              return {
                target: "reverting",
                input: { position: context.asking.message.position },
                context: { asking: null },
              };
            }

            return {
              target: "starting",
              context: { asking: null },
            };
          },
          "demo.reset": ({ context }) => {
            if (!context.demo) return;

            return {
              context: {
                demoMessages: [],
                notice: null,
                draft: "",
                offered: null,
              },
            };
          },
        },
      },
      sending: {
        invoke: {
          id: "send",
          src: "send",
          input: ({ input }) => input,
          onDone: ({ context, event, input }, enq) => {
            const response = event.output;

            if (response.kind === "replied") {
              const offered = resolveReplyView(response, input.sent, context.view, enq.emit);

              return {
                target: "idle",
                context: {
                  draft: "",
                  pendingText: null,
                  notice: null,
                  offered,
                  answers: context.demo ? context.answers : new Map(),
                  demoMessages: context.demo
                    ? [...context.demoMessages, response.message]
                    : context.demoMessages,
                },
              };
            }

            return {
              target: "idle",
              context: {
                draft: input.text,
                pendingText: null,
                notice: response.message,
              },
            };
          },
          onError: ({ event, input }) => ({
            target: "idle",
            context: {
              draft: input.text,
              pendingText: null,
              notice:
                event.error instanceof Response && event.error.status === 409
                  ? CONFLICT_NOTICE
                  : "Não foi possível enviar o pedido ao assistente.",
            },
          }),
        },
      },
      confirming: {
        invoke: {
          id: "confirm",
          src: "confirm",
          input: ({ input }) => input,
          onDone: ({ context, event, input }, enq) => {
            const offered = resolveReplyView(event.output, input.sent, context.view, enq.emit);

            return {
              target: "idle",
              context: {
                answers: new Map(),
                notice: null,
                offered,
              },
            };
          },
          onError: ({ event }) => ({
            target: "idle",
            context: {
              answers: new Map(),
              notice:
                event.error instanceof Response && event.error.status === 409
                  ? CONFLICT_NOTICE
                  : "Houve um erro ao enviar a resposta ao assistente. O painel mostra o que ficou guardado.",
            },
          }),
        },
      },
      reverting: {
        invoke: {
          id: "revert",
          src: "revert",
          input: ({ input }) => input,
          onDone: ({ event }) => ({
            target: "idle",
            context: {
              draft: event.output.text,
              notice: null,
              answers: new Map(),
              opened: null,
              offered: null,
            },
          }),
          onError: ({ event }) => ({
            target: "idle",
            context: {
              notice:
                event.error instanceof Response && event.error.status === 409
                  ? CONFLICT_NOTICE
                  : "Não foi possível reverter a conversa.",
            },
          }),
        },
      },
      starting: {
        invoke: {
          id: "start",
          src: "start",
          onDone: () => ({
            target: "idle",
            context: {
              notice: null,
              answers: new Map(),
              opened: null,
              offered: null,
            },
          }),
          onError: ({ event }) => ({
            target: "idle",
            context: {
              notice:
                event.error instanceof Response && event.error.status === 409
                  ? CONFLICT_NOTICE
                  : "Não foi possível começar uma nova conversa.",
            },
          }),
        },
      },
    },
  });
}

export type AssistantPanelMachine = ReturnType<typeof createAssistantPanelMachine>;
