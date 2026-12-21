import { createAsyncLogic, setup, types } from "xstate";
import { DiscoveryView } from "../../../shared/modules/discovery/discovery.js";
import type { CommentItemView, ConversationMessageView } from "../modules/assistant/assistant.js";
import type { ConfirmChangesOutputDto } from "../modules/assistant/useCases/confirmChanges/confirmChanges.controller.js";
import type { SendMessageOutputDto } from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import { changesWhatIsShown, shownByReply, tooManyItemsRefusal } from "./assistantAnswers.js";

/** What a reply asks the page to show: the view the assistant ended with, and the screen it opened. */
export type AssistantViewChange = ReturnType<typeof shownByReply>;

/** The question the person answers before the conversation is reverted to a message, or restarted. */
export type Asking =
  | { readonly kind: "revert"; readonly position: number }
  | { readonly kind: "new" };

/** One message the person sends, with the view the page showed when it left. */
export type SendRequest = {
  readonly text: string;
  readonly position: number;
  readonly sent: DiscoveryView;
  readonly itemIds: readonly string[];
  readonly demo: boolean;
};

/** The person's answers to every pending change of one message. */
export type ConfirmRequest = {
  readonly answers: ReadonlyMap<string, boolean>;
  readonly message: ConversationMessageView;
  readonly sent: DiscoveryView;
};

/**
 * The server calls the panel makes. Each one also keeps the query cache in step with the server,
 * so the cache is right even when the panel is gone before the call settles.
 */
export type AssistantPanelRequests = {
  readonly send: (request: SendRequest) => Promise<SendMessageOutputDto>;
  readonly confirm: (request: ConfirmRequest) => Promise<ConfirmChangesOutputDto>;
  readonly revert: (position: number) => Promise<{ readonly text: string }>;
  readonly start: () => Promise<void>;
};

const conflictNotice = "A conversa foi atualizada por outro pedido. Tente novamente.";

/**
 * A reply's view goes to the page when the person's view is still the one the request carried;
 * otherwise the person keeps theirs and the panel offers the result (PRD story 37). A reply that
 * changed neither the view nor the screen has nothing to show or to offer.
 */
function placeReply(
  reply: Parameters<typeof shownByReply>[0],
  sent: DiscoveryView,
  shown: DiscoveryView,
): { readonly show: AssistantViewChange } | { readonly offer: AssistantViewChange } | null {
  const result = shownByReply(reply);

  if (!changesWhatIsShown(result, sent)) return null;

  return DiscoveryView.same(shown, sent) ? { show: result } : { offer: result };
}

const noAnswers: ReadonlyMap<string, boolean> = new Map();

/**
 * The assistant panel's coordinator. One of five states is active at a time: `idle`, or one server
 * call in flight. Only `idle` accepts the person's requests, so no two calls overlap. A reply
 * arriving after the panel unmounts finds the actor stopped and changes nothing on the page.
 */
export function createAssistantPanelMachine(requests: AssistantPanelRequests) {
  const panel = setup({
    schemas: {
      input: types<{ readonly demo: boolean; readonly view: DiscoveryView }>(),
      context: types<{
        readonly demo: boolean;
        /** What the page shows now, not what it showed when a request left. */
        readonly view: DiscoveryView;
        readonly draft: string;
        readonly notice: string | null;
        /** The message on its way, drawn before the server stores it. */
        readonly pendingText: string | null;
        /** The answers the person gave to the last message's pending changes, by step. */
        readonly answers: ReadonlyMap<string, boolean>;
        readonly opened: CommentItemView | null;
        readonly asking: Asking | null;
        readonly offered: AssistantViewChange | null;
        /** Demo guests share one identity, so only the panel holds their transcript. */
        readonly demoMessages: readonly ConversationMessageView[];
      }>(),
      events: {
        "view.change": types<{ readonly view: DiscoveryView }>(),
        "draft.change": types<{ readonly text: string }>(),
        submit: types<{
          readonly text: string;
          readonly position: number;
          /** `undefined` while the unsent context has not loaded. */
          readonly itemIds: readonly string[] | undefined;
        }>(),
        answer: types<{
          readonly message: ConversationMessageView;
          readonly stepId: string;
          readonly confirmed: boolean;
        }>(),
        "ask.revert": types<{ readonly position: number }>(),
        "ask.new": types<{}>(),
        "ask.confirm": types<{}>(),
        "ask.cancel": types<{}>(),
        "comment.open": types<{ readonly comment: CommentItemView }>(),
        "comment.close": types<{}>(),
        "offer.take": types<{}>(),
        "demo.reset": types<{}>(),
      },
      emitted: {
        show: types<{ readonly result: AssistantViewChange }>(),
      },
    },
    actors: {
      send: createAsyncLogic({
        run: ({ input }: { input: SendRequest }) => requests.send(input),
      }),
      confirm: createAsyncLogic({
        run: ({ input }: { input: ConfirmRequest }) => requests.confirm(input),
      }),
      revert: createAsyncLogic({
        run: ({ input }: { input: { readonly position: number } }) =>
          requests.revert(input.position),
      }),
      start: createAsyncLogic({ run: () => requests.start() }),
    },
    states: {
      idle: {},
      sending: { schemas: { input: types<SendRequest>() } },
      confirming: { schemas: { input: types<ConfirmRequest>() } },
      reverting: { schemas: { input: types<{ readonly position: number }>() } },
      starting: {},
    },
  });

  return panel.createMachine({
    id: "assistantPanel",
    context: ({ input }) => ({
      demo: input.demo,
      view: input.view,
      draft: "",
      notice: null,
      pendingText: null,
      answers: noAnswers,
      opened: null,
      asking: null,
      offered: null,
      demoMessages: [],
    }),
    initial: "idle",
    on: {
      // The page renders a new view object each time; an equal view changes nothing.
      "view.change": ({ context, event }) =>
        DiscoveryView.same(context.view, event.view)
          ? undefined
          : { context: { view: event.view } },
      "comment.open": ({ event }) => ({ context: { opened: event.comment } }),
      "comment.close": () => ({ context: { opened: null } }),
      "ask.cancel": () => ({ context: { asking: null } }),
      // The offer a click takes: a second click before the banner is gone finds none.
      "offer.take": ({ context }, enq) => {
        if (context.offered === null) return undefined;

        enq.emit({ type: "show", result: context.offered });

        return { context: { offered: null } };
      },
    },
    states: {
      idle: {
        on: {
          "draft.change": ({ event }) => ({ context: { draft: event.text, notice: null } }),
          submit: ({ context, event }) => {
            const text = event.text.trim();

            if (text.length === 0)
              return { context: { notice: "Escreva um pedido antes de enviar." } };

            if (event.itemIds === undefined)
              return { context: { notice: "O contexto ainda não carregou. Tente de novo." } };

            // Refused before it is sent: the text stays in the field, for the person to shorten the list.
            const refusal = tooManyItemsRefusal(event.itemIds.length);

            if (refusal !== null) return { context: { notice: refusal } };

            return {
              target: "sending",
              input: {
                text,
                position: event.position,
                sent: context.view,
                itemIds: event.itemIds,
                demo: context.demo,
              },
              context: { notice: null, offered: null, asking: null, pendingText: text, draft: "" },
            };
          },
          // The answers go together, once every pending change of the message is answered.
          answer: ({ context, event }) => {
            const answers = new Map(context.answers).set(event.stepId, event.confirmed);
            const pending = event.message.steps.filter((step) => step.confirmation === "pending");

            if (!pending.every((step) => answers.has(step.id))) return { context: { answers } };

            return {
              target: "confirming",
              input: { answers, message: event.message, sent: context.view },
              context: { answers, asking: null },
            };
          },
          "ask.revert": ({ event }) => ({
            context: { asking: { kind: "revert", position: event.position } },
          }),
          "ask.new": () => ({ context: { asking: { kind: "new" } } }),
          "ask.confirm": ({ context }) => {
            if (context.asking === null) return undefined;

            return context.asking.kind === "revert"
              ? {
                  target: "reverting",
                  input: { position: context.asking.position },
                  context: { asking: null },
                }
              : { target: "starting", context: { asking: null } };
          },
          "demo.reset": () => ({
            context: { demoMessages: [], notice: null, draft: "", offered: null },
          }),
        },
      },
      sending: {
        invoke: {
          src: "send",
          input: ({ input }) => input,
          onDone: ({ context, event, input }, enq) => {
            const response = event.output;

            if (response.kind !== "replied")
              return {
                target: "idle",
                context: { pendingText: null, draft: input.text, notice: response.message },
              };

            const placed = placeReply(response, input.sent, context.view);

            if (placed !== null && "show" in placed)
              enq.emit({ type: "show", result: placed.show });

            return {
              target: "idle",
              context: {
                pendingText: null,
                draft: "",
                notice: null,
                // The earlier changes that waited are now «Não confirmada»: answers given to them are void.
                answers: noAnswers,
                offered: placed !== null && "offer" in placed ? placed.offer : context.offered,
                demoMessages: context.demo
                  ? [...context.demoMessages, response.message]
                  : context.demoMessages,
              },
            };
          },
          onError: ({ event, input }) => ({
            target: "idle",
            context: {
              pendingText: null,
              draft: input.text,
              notice:
                event.error instanceof Response && event.error.status === 409
                  ? conflictNotice
                  : "Não foi possível enviar o pedido ao assistente.",
            },
          }),
        },
      },
      confirming: {
        invoke: {
          src: "confirm",
          input: ({ input }) => input,
          onDone: ({ context, event, input }, enq) => {
            // The resumed request may have changed the view or opened a screen, as a send's reply does.
            const placed = placeReply(event.output, input.sent, context.view);

            if (placed !== null && "show" in placed)
              enq.emit({ type: "show", result: placed.show });

            return {
              target: "idle",
              context: {
                answers: noAnswers,
                notice: null,
                offered: placed !== null && "offer" in placed ? placed.offer : context.offered,
              },
            };
          },
          onError: ({ event }) => ({
            target: "idle",
            context: {
              answers: noAnswers,
              notice:
                event.error instanceof Response && event.error.status === 409
                  ? conflictNotice
                  : "Houve um erro ao enviar a resposta ao assistente. O painel mostra o que ficou guardado.",
            },
          }),
        },
      },
      reverting: {
        invoke: {
          src: "revert",
          input: ({ input }) => input,
          // A reverted message's text goes back to the request field, so the person can send it again.
          onDone: ({ event }) => ({
            target: "idle",
            context: {
              draft: event.output.text,
              notice: null,
              answers: noAnswers,
              opened: null,
              offered: null,
            },
          }),
          onError: ({ event }) => ({
            target: "idle",
            context: {
              notice:
                event.error instanceof Response && event.error.status === 409
                  ? conflictNotice
                  : "Não foi possível reverter a conversa.",
            },
          }),
        },
      },
      starting: {
        invoke: {
          src: "start",
          onDone: () => ({
            target: "idle",
            context: { notice: null, answers: noAnswers, opened: null, offered: null },
          }),
          onError: ({ event }) => ({
            target: "idle",
            context: {
              notice:
                event.error instanceof Response && event.error.status === 409
                  ? conflictNotice
                  : "Não foi possível começar uma nova conversa.",
            },
          }),
        },
      },
    },
  });
}
