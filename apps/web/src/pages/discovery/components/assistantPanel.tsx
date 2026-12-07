import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { StepOutcome } from "../../../shared/actions/actions.js";
import {
  DiscoveryView,
  viewDtoOf,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import type {
  CommentItemView,
  ContextItemView,
  ContextView,
  ConversationMessageView,
  ConversationStepView,
  ConversationView,
  DataChangeView,
} from "../modules/assistant/assistant.js";
import { confirmChanges } from "../modules/assistant/useCases/confirmChanges/confirmChanges.controller.js";
import { getConversation } from "../modules/assistant/useCases/getConversation/getConversation.controller.js";
import {
  sendMessage,
  type SendMessageOutputDto,
} from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import { answersToSend, changesWhatIsShown, supersededPending } from "./assistantAnswers.js";
import { contextOperations } from "./context/contextOperations.js";
import { ContextList, contextQueryKey } from "./context/contextList.js";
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
  awaitingConfirmation: "",
} as const satisfies Record<StepOutcome, string>;

// What a data change that is no longer waiting says about itself.
const confirmationLabel = {
  confirmed: "",
  cancelled: " (Cancelada)",
  naoConfirmada: " (Não confirmada)",
} as const;

function valueText({ text, origin }: DataChangeView["from"]) {
  return origin === undefined ? text : `${text} (${origin})`;
}

/** «nome: de Prumod de teste para Prumod Leiria»: each field a data step changed, old and new value. */
function DataChangeList({ changes }: { readonly changes: readonly DataChangeView[] }) {
  if (changes.length === 0) return null;

  return (
    <ul aria-label="Alterações" className="m-0 mt-1 w-full list-none p-0 text-muted">
      {changes.map((change) => (
        <li key={change.label}>
          {change.label}: de {valueText(change.from)} para {valueText(change.to)}
        </li>
      ))}
    </ul>
  );
}

function stepLabelOf(step: ConversationStepView) {
  if (step.confirmation === "pending") return "";

  if (step.confirmation === undefined || step.confirmation === "confirmed")
    return stepOutcomeLabel[step.outcome];

  return confirmationLabel[step.confirmation];
}

function AnswerButtons({
  disabled,
  onAnswer,
}: {
  readonly disabled: boolean;
  readonly onAnswer: (confirmed: boolean) => void;
}) {
  const button =
    "mt-0 h-7 rounded-[7px] border px-3 py-0 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <span className="flex gap-1.5">
      <button
        type="button"
        disabled={disabled}
        className={`${button} border-accent bg-accent text-onaccent`}
        onClick={() => onAnswer(true)}
      >
        Confirmar
      </button>
      <button
        type="button"
        disabled={disabled}
        className={`${button} border-line bg-panel2 text-fg`}
        onClick={() => onAnswer(false)}
      >
        Cancelar
      </button>
    </span>
  );
}

function StepList({
  steps,
  answers,
  disabled,
  onAnswer,
}: {
  readonly steps: readonly ConversationStepView[];
  /** The answers the person already gave to this message's pending changes, by step. */
  readonly answers: ReadonlyMap<string, boolean>;
  readonly disabled: boolean;
  readonly onAnswer: (stepId: string, confirmed: boolean) => void;
}) {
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
            {stepLabelOf(step) ? <span className="text-muted">{stepLabelOf(step)}</span> : null}
            <DataChangeList changes={step.dataChanges} />
          </span>
          {step.confirmation === "pending" ? (
            <span className="flex w-full items-center justify-between gap-2 pl-4">
              <span className="font-semibold text-fg">Confirmar?</span>
              <AnswerButtons
                disabled={disabled || answers.has(step.id)}
                onAnswer={(confirmed) => onAnswer(step.id, confirmed)}
              />
            </span>
          ) : null}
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

/** A comment message's label: «Comentário sobre “…”», with the names of what the comment refers to. */
function commentLabel(comment: CommentItemView) {
  return `Comentário sobre “${comment.targets.map((target) => target.name).join(", ")}”`;
}

/** The comments and citations that a request carried, as the conversation lists them under it. */
function SentItems({ items }: { readonly items: readonly ContextItemView[] }) {
  return (
    <ul
      aria-label="Contexto enviado com o pedido"
      data-sent-with-request
      className="m-0 flex list-none flex-col gap-1 p-0"
    >
      {items.map((item) => (
        <li
          key={item.id}
          data-sent-item
          className="rounded-[7px] border border-line bg-panel px-2 py-1.5 text-xs text-fg"
        >
          {item.kind === "comment"
            ? `Comentário sobre ${item.targets.map((target) => target.label).join(", ")}: «${item.text}»`
            : `Citação (${item.origin}): «${item.excerpt ?? "sem excerto"}»`}
        </li>
      ))}
    </ul>
  );
}

/** The comment message opened on the page: its text and the lotes or places it refers to. */
function CommentViewer({
  comment,
  onClose,
}: {
  readonly comment: CommentItemView;
  readonly onClose: () => void;
}) {
  return (
    <section
      role="dialog"
      aria-label="Comentário enviado"
      className="flex flex-col gap-2 border-t border-line bg-panel2 p-3 text-xs text-fg"
    >
      <h3 className="m-0 text-xs font-semibold">Comentário enviado</h3>
      <p className="m-0 whitespace-pre-wrap break-words">{comment.text}</p>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-muted">
        {comment.targets.map((target) => (
          <li key={target.id}>{target.label}</li>
        ))}
      </ul>
      <button
        type="button"
        className="m-0 cursor-pointer self-end rounded-[7px] border border-line bg-panel px-3 py-1 text-xs text-fg hover:border-accent"
        onClick={onClose}
      >
        Fechar
      </button>
    </section>
  );
}

function MessageTurn({
  message,
  sent,
  answers,
  disabled,
  onAnswer,
  onOpenComment,
}: {
  readonly message: ConversationMessageView;
  /** The context items that went with this message. */
  readonly sent: readonly ContextItemView[];
  readonly answers: ReadonlyMap<string, boolean>;
  readonly disabled: boolean;
  readonly onAnswer: (stepId: string, confirmed: boolean) => void;
  readonly onOpenComment: (comment: CommentItemView) => void;
}) {
  // While changes wait for the person, the question is drawn with them, not as the reply.
  const waiting = message.outcome === "awaitingConfirmation";

  const comment =
    message.kind === "comment"
      ? sent.find((item): item is CommentItemView => item.kind === "comment")
      : undefined;

  return (
    <div className="flex flex-col gap-2" data-turn-position={message.position}>
      {comment === undefined ? null : (
        <button
          type="button"
          data-comment-message
          className="m-0 max-w-[85%] cursor-pointer self-end rounded-[10px] rounded-br-[3px] border border-accent bg-panel px-2.5 py-1.5 text-left text-xs font-medium text-fg"
          onClick={() => onOpenComment(comment)}
        >
          {commentLabel(comment)}
        </button>
      )}
      <div className="max-w-[85%] self-end rounded-[10px] rounded-br-[3px] bg-accent px-2.5 py-2 text-xs whitespace-pre-wrap break-words text-onaccent">
        {message.text}
      </div>
      {message.kind === "request" && sent.length > 0 ? <SentItems items={sent} /> : null}
      <div className="self-stretch rounded-[10px] rounded-bl-[3px] border border-line bg-panel2 px-2.5 py-2 text-xs text-fg">
        <StepList steps={message.steps} answers={answers} disabled={disabled} onAnswer={onAnswer} />
        {waiting ? null : <div className="whitespace-pre-wrap break-words">{message.reply}</div>}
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
  const [answers, setAnswers] = useState<ReadonlyMap<string, boolean>>(new Map());
  // The comment message the person opened on the page; it changes nothing else.
  const [opened, setOpened] = useState<CommentItemView | null>(null);

  const conversation = useQuery({
    queryKey: ["assistantConversation"],
    queryFn: () => getConversation(),
  });

  const send = useMutation({
    mutationFn: async (payload: {
      text: string;
      position: number;
      sent: DiscoveryView;
      itemIds: readonly string[];
    }) =>
      sendMessage({
        data: {
          text: payload.text,
          itemIds: [...payload.itemIds],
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
        const changed = changesWhatIsShown(result, variables.sent);

        // The person's view is theirs when it changed meanwhile: the reply never replaces it.
        if (changed && mounted.current) {
          if (DiscoveryView.same(shown.current, variables.sent)) void onShow(result);
          else setOfferedResult(result);
        }

        setDraft("");
        setNotice(null);
        // The earlier changes that waited are now «Não confirmada», and answers given to them are void.
        setAnswers(new Map());
        queryClient.setQueryData<ConversationView>(["assistantConversation"], (previous) => ({
          messages: [...supersededPending(previous?.messages ?? []), response.message],
          sent: previous?.sent ?? [],
          nextPosition: response.nextPosition,
          summarizedThrough: response.summarizedThrough,
          mode: previous?.mode ?? "confirm",
        }));

        return;
      }

      setDraft(variables.text);
      setNotice(response.message);
    },
    // Whatever the reply, the unsent list and the conversation are read again: the reply's cache
    // entry does not carry the items the request sent with it, so the server's copy is the one kept.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: contextQueryKey });
      void queryClient.invalidateQueries({ queryKey: ["assistantConversation"] });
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

  // The person's answers to a message's pending changes go together, once every one is answered.
  const confirm = useMutation({
    mutationFn: async (payload: {
      answers: ReadonlyMap<string, boolean>;
      message: ConversationMessageView;
    }) =>
      confirmChanges({
        data: {
          answers: answersToSend(payload.message, payload.answers),
          position: payload.message.nextRunPosition,
        },
      }),
    onSuccess: (response) => {
      setAnswers(new Map());
      setNotice(null);

      // A confirmed change alters what the page shows: the company's profile and radius (in the
      // listing), a lote's categoria, and any consulta or comparison open.
      if (
        response.message.steps.some((step) => step.kind === "data" && step.outcome === "applied")
      ) {
        for (const key of ["listLotes", "getConcurso", "getComparison", "companyProfile"])
          void queryClient.invalidateQueries({ queryKey: [key] });
      }

      queryClient.setQueryData<ConversationView>(["assistantConversation"], (previous) => ({
        messages: (previous?.messages ?? []).map((each) =>
          each.id === response.message.id ? response.message : each,
        ),
        sent: previous?.sent ?? [],
        nextPosition: response.nextPosition,
        summarizedThrough: response.summarizedThrough,
        mode: previous?.mode ?? "confirm",
      }));
    },
    onError: (error) => {
      setAnswers(new Map());

      if (error instanceof Response && error.status === 409) {
        setNotice("A conversa foi atualizada por outro pedido. Tente novamente.");
        void queryClient.invalidateQueries({ queryKey: ["assistantConversation"] });

        return;
      }

      setNotice("Não foi possível enviar a resposta ao assistente.");
    },
  });

  const isWorking = send.isPending || confirm.isPending;
  // Until the conversation is read, its next position is unknown: sending now would claim
  // position 1 and be refused with a conflict.
  const cannotSend = isWorking || conversation.isPending;
  const messages = conversation.data?.messages ?? [];
  const nextPosition = conversation.data?.nextPosition ?? 1;
  const summarizedThrough = conversation.data?.summarizedThrough ?? null;

  // The items each message carried, by message: a request's attached context, or a comment message's comment.
  const sentByMessage = new Map(
    (conversation.data?.sent ?? []).map((group) => [group.messageId, group.items] as const),
  );

  function answer(message: ConversationMessageView, stepId: string, confirmed: boolean) {
    const next = new Map(answers).set(stepId, confirmed);
    const pending = message.steps.filter((step) => step.confirmation === "pending");

    setAnswers(next);

    if (pending.every((step) => next.has(step.id))) confirm.mutate({ answers: next, message });
  }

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
    // The request carries the unsent items the person sees in the list above the conversation.
    const itemIds = queryClient.getQueryData<ContextView>(contextQueryKey)?.items ?? [];

    send.mutate({
      text: trimmed,
      position: nextPosition,
      sent: view,
      itemIds: itemIds.map((item) => item.id),
    });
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

      {opened === null ? null : <CommentViewer comment={opened} onClose={() => setOpened(null)} />}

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
            <MessageTurn
              message={message}
              sent={sentByMessage.get(message.id) ?? []}
              answers={answers}
              disabled={isWorking}
              onAnswer={(stepId, confirmed) => answer(message, stepId, confirmed)}
              onOpenComment={setOpened}
            />
            {message.position === summarizedThrough ? <SummaryNote /> : null}
          </Fragment>
        ))}

        {pendingText !== null || confirm.isPending ? (
          <div className="flex flex-col gap-2">
            {pendingText === null ? null : (
              <div className="max-w-[85%] self-end rounded-[10px] rounded-br-[3px] bg-accent px-2.5 py-2 text-xs whitespace-pre-wrap break-words text-onaccent">
                {pendingText}
              </div>
            )}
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
