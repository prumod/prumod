import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { StepOutcome } from "../../../shared/actions/actions.js";
import {
  DiscoveryView,
  viewDtoOf,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import type {
  ConversationMessageView,
  ConversationStepView,
  ConversationView,
} from "../modules/assistant/assistant.js";
import { getConversation } from "../modules/assistant/useCases/getConversation/getConversation.controller.js";
import {
  sendMessage,
  type SendMessageOutputDto,
} from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import { contextOperations } from "./context/contextOperations.js";
import { ContextList } from "./context/contextList.js";
import { SuggestedRequests } from "./suggestedRequests.js";

const stepOutcomeTone = {
  applied: "text-accent",
  limited: "text-amber",
  refused: "text-danger",
  awaitingConfirmation: "text-amber",
} as const satisfies Record<StepOutcome, string>;

const stepOutcomeLabel = {
  applied: "",
  limited: " (limitado)",
  refused: " (recusado)",
  awaitingConfirmation: " (aguarda confirmação)",
} as const satisfies Record<StepOutcome, string>;

function StepList({ steps }: { readonly steps: readonly ConversationStepView[] }) {
  if (steps.length === 0) return null;

  return (
    <ol
      aria-label="Passos dados"
      className="m-0 mb-2 list-none rounded-md border border-line bg-panel px-2 py-0"
    >
      {steps.map((step, index) => (
        <li
          key={step.id}
          className={`flex flex-wrap items-baseline gap-1.5 py-1.5 text-xs ${index === 0 ? "" : "border-t border-line"}`}
        >
          <span className="font-mono text-muted">{index + 1}</span>
          <span className="min-w-0 flex-1 break-words">
            <span className={`font-semibold ${stepOutcomeTone[step.outcome]}`}>{step.effect}</span>
            {stepOutcomeLabel[step.outcome] ? (
              <span className="text-muted">{stepOutcomeLabel[step.outcome]}</span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Marks where the conversation's summary ends: the messages above it reach the model only as the summary. */
function SummaryNote() {
  return (
    <p className="m-0 border-t border-line pt-1.5 text-center text-xs text-muted">
      Conversa resumida
    </p>
  );
}

function MessageTurn({ message }: { readonly message: ConversationMessageView }) {
  return (
    <div className="flex flex-col gap-2" data-turn-position={message.position}>
      <div className="max-w-[85%] self-end rounded-[10px] rounded-br-[3px] bg-accent px-2.5 py-2 text-xs whitespace-pre-wrap break-words text-onaccent">
        {message.text}
      </div>
      <div className="self-stretch rounded-[10px] rounded-bl-[3px] border border-line bg-panel2 px-2.5 py-2 text-xs text-fg">
        <StepList steps={message.steps} />
        <div className="whitespace-pre-wrap break-words">{message.reply}</div>
      </div>
    </div>
  );
}

/** What a reply asks the page to show: the view the assistant ended with, and the screen it opened. */
export type AssistantViewChange = {
  readonly view: DiscoveryView;
  readonly screen: Screen | null;
};

/**
 * Assistant panel starting from initial-visual's `.pa` / `.chat` / `.steps` / `.comp` layout
 * (PRD stories 33, 36 and 38): shows each message, its executed steps before the reply, and «a
 * trabalhar…» while the server runs. A request carries the view the page shows; a reply's view
 * goes to `onShow` when the person has not changed theirs meanwhile (PRD story 37). Otherwise the
 * person keeps theirs and the panel offers «Mostrar o resultado do assistente».
 */
export function AssistantPanel({
  view,
  onShow,
}: {
  readonly view: DiscoveryView;
  readonly onShow: (result: AssistantViewChange) => void | Promise<void>;
}) {
  const queryClient = useQueryClient();
  const shown = useRef(view);
  const mounted = useRef(true);
  const [offered, setOffered] = useState<AssistantViewChange | null>(null);
  // The offer a click takes: a second click before the banner is gone finds none.
  const offer = useRef<AssistantViewChange | null>(null);

  function setOfferedResult(result: AssistantViewChange | null) {
    offer.current = result;
    setOffered(result);
  }

  // What the page shows when a reply arrives, not what it showed when the request left. Set before
  // the browser paints, so a reply that lands right after a change of the page reads that change.
  useLayoutEffect(() => {
    shown.current = view;
  }, [view]);

  // A reply that arrives after the person left the discovery has no page to show its view on.
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);

  const conversation = useQuery({
    queryKey: ["assistantConversation"],
    queryFn: () => getConversation(),
  });

  const send = useMutation({
    mutationFn: async (payload: { text: string; position: number; sent: DiscoveryView }) =>
      sendMessage({
        data: {
          text: payload.text,
          view: viewDtoOf(payload.sent),
          position: payload.position,
        },
      }),
    onSuccess: (response: SendMessageOutputDto, variables) => {
      setPendingText(null);

      if (response.kind === "replied") {
        const result: AssistantViewChange = {
          view: DiscoveryView.of(response.view.search, response.view.selection),
          screen: response.screen,
        };

        // A reply that changed neither the view nor the screen has nothing to show or to offer.
        const changed = !DiscoveryView.same(result.view, variables.sent) || result.screen !== null;

        // The person's view is theirs when it changed meanwhile: the reply never replaces it.
        if (changed && mounted.current) {
          if (DiscoveryView.same(shown.current, variables.sent)) void onShow(result);
          else setOfferedResult(result);
        }

        setDraft("");
        setNotice(null);
        queryClient.setQueryData<ConversationView>(["assistantConversation"], (previous) => ({
          messages: [...(previous?.messages ?? []), response.message],
          nextPosition: response.nextPosition,
          summarizedThrough: response.summarizedThrough,
        }));

        return;
      }

      setDraft(variables.text);
      setNotice(response.message);
    },
    onError: (error, variables) => {
      setPendingText(null);
      setDraft(variables.text);

      if (error instanceof Response && error.status === 409) {
        setNotice("A conversa foi atualizada por outro pedido. Tente novamente.");
        void queryClient.invalidateQueries({ queryKey: ["assistantConversation"] });

        return;
      }

      setNotice("Não foi possível enviar o pedido ao assistente.");
    },
  });

  const isWorking = send.isPending;
  // Until the conversation is read, its next position is unknown: sending now would claim
  // position 1 and be refused with a conflict.
  const cannotSend = isWorking || conversation.isPending;
  const messages = conversation.data?.messages ?? [];
  const nextPosition = conversation.data?.nextPosition ?? 1;
  const summarizedThrough = conversation.data?.summarizedThrough ?? null;

  function submit(text: string) {
    if (cannotSend) return;

    const trimmed = text.trim();

    if (trimmed.length === 0) {
      setNotice("Escreva um pedido antes de enviar.");

      return;
    }

    setNotice(null);
    setOfferedResult(null);
    setPendingText(trimmed);
    setDraft("");
    send.mutate({ text: trimmed, position: nextPosition, sent: view });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(draft);
  }

  // What choosing a suggested request does (decision #267-2, as initial-visual does): it is sent at
  // once. To fill the request field instead, call `setDraft(text)` here.
  function chooseSuggestion(text: string) {
    submit(text);
  }

  const showSuggestions = conversation.isSuccess && messages.length === 0 && pendingText === null;

  return (
    <section
      aria-label="Assistente"
      className="flex min-h-[26rem] flex-col overflow-hidden rounded-lg border border-line bg-panel lg:sticky lg:top-4 lg:max-h-[calc(100dvh-6rem)]"
    >
      <div className="flex items-baseline justify-between gap-2 border-b border-line px-3 py-2.5">
        <h2 className="m-0 text-sm font-semibold text-fg">Assistente</h2>
      </div>

      {showSuggestions ? (
        <SuggestedRequests disabled={cannotSend} onChoose={chooseSuggestion} />
      ) : null}

      <ContextList operations={contextOperations} />

      <div
        role="log"
        aria-label="Conversa"
        aria-live="polite"
        tabIndex={0}
        className="flex min-h-[16rem] flex-1 flex-col gap-2.5 overflow-auto p-3"
      >
        {conversation.isError ? (
          <p role="alert" className="m-0 text-xs">
            Não foi possível carregar a conversa.
          </p>
        ) : null}

        {messages.length === 0 && pendingText === null ? (
          <p className="m-0 text-xs text-muted">
            Faça uma pergunta sobre os concursos dentro do raio, por exemplo «o que há hoje até 30
            km?».
          </p>
        ) : null}

        {messages.map((message) => (
          <Fragment key={message.id}>
            <MessageTurn message={message} />
            {message.position === summarizedThrough ? <SummaryNote /> : null}
          </Fragment>
        ))}

        {pendingText !== null ? (
          <div className="flex flex-col gap-2">
            <div className="max-w-[85%] self-end rounded-[10px] rounded-br-[3px] bg-accent px-2.5 py-2 text-xs whitespace-pre-wrap break-words text-onaccent">
              {pendingText}
            </div>
            <div className="self-stretch rounded-[10px] rounded-bl-[3px] border border-line bg-panel2 px-2.5 py-2 text-xs text-muted">
              <p role="status" className="m-0 min-h-0 text-xs text-muted">
                a trabalhar…
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {offered === null ? null : (
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-panel2 px-3 py-2 text-xs">
          <span className="min-w-0 flex-1 text-muted">
            Mudou o que é mostrado enquanto o assistente trabalhava.
          </span>
          <button
            type="button"
            onClick={() => {
              const taken = offer.current;

              if (taken === null) return;

              setOfferedResult(null);
              void onShow(taken);
            }}
            className="h-7 shrink-0 cursor-pointer rounded-[7px] border border-accent bg-accent px-3 py-0 text-xs font-medium text-onaccent"
          >
            Mostrar o resultado do assistente
          </button>
        </div>
      )}

      <div className="border-t border-line bg-panel px-3 py-2.5">
        <form className="mt-0 flex max-w-none items-center gap-1.5" onSubmit={handleSubmit}>
          <input
            type="text"
            aria-label="Mensagem"
            placeholder="Pergunte sobre as obras…"
            autoComplete="off"
            disabled={isWorking}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);

              if (notice !== null) setNotice(null);
            }}
            className="h-8 flex-1 rounded-[7px] border border-line bg-panel2 px-2.5 py-0 text-xs text-fg focus:border-accent disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={cannotSend}
            className="mt-0 h-8 shrink-0 rounded-[7px] border border-accent bg-accent px-3 py-0 text-xs font-medium text-onaccent"
          >
            Enviar
          </button>
        </form>
        {notice !== null ? (
          <p role="alert" className="m-0 mt-1.5 text-xs">
            {notice}
          </p>
        ) : null}
      </div>
    </section>
  );
}
