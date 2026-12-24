import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { StepOutcome } from "../../../shared/actions/actions.js";
import {
  DiscoveryView,
  viewDtoOf,
  type DiscoveryViewDto,
  type Screen,
} from "../../../shared/modules/discovery/discovery.js";
import type {
  CommentItemView,
  ContextItemView,
  ConversationMessageView,
  ConversationStepView,
  ConversationView,
  DataChangeView,
} from "../modules/assistant/assistant.js";
import { confirmChanges } from "../modules/assistant/useCases/confirmChanges/confirmChanges.controller.js";
import { getConversation } from "../modules/assistant/useCases/getConversation/getConversation.controller.js";
import { newConversation } from "../modules/assistant/useCases/newConversation/newConversation.controller.js";
import { revert } from "../modules/assistant/useCases/revert/revert.controller.js";
import {
  sendMessage,
  type SendMessageOutputDto,
} from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import {
  answersToSend,
  attachedItemIds,
  changesWhatIsShown,
  staleAfterConfirm,
  dataKeysOf,
  staleAfterFailedRequest,
  staleAfterSend,
  supersededPending,
  tooManyItemsRefusal,
} from "./assistantAnswers.js";
import { ConfirmDelete } from "./context/confirmDelete.js";
import { contextOperations } from "./context/contextOperations.js";
import { ContextList, contextQueryKey } from "./context/contextList.js";
import { CommentMessage, SentItems } from "./sentItems.js";
import { SuggestedRequests } from "./suggestedRequests.js";
import {
  rememberSizes,
  rememberedHeight,
  visibleIfRemembered,
  sizesIn,
} from "../../../shared/rememberedSizes/rememberedSizes.js";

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

// What a data change that is no longer waiting says about itself. A change still `applying` was
// confirmed, and the request that wrote it failed before it could tell: the next request settles it.
const confirmationLabel = {
  applying: " (por verificar)",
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
  readonly onAnswer: ((stepId: string, confirmed: boolean) => void) | undefined;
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
            <span
              className={`font-semibold ${stepOutcomeTone[step.confirmation === "applying" ? "awaitingConfirmation" : step.outcome]}`}
            >
              {step.effect}
            </span>
            {stepLabelOf(step) ? <span className="text-muted">{stepLabelOf(step)}</span> : null}
            <DataChangeList changes={step.dataChanges} />
          </span>
          {onAnswer && step.confirmation === "pending" ? (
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
  onRevert,
}: {
  readonly message: ConversationMessageView;
  /** The context items that went with this message. */
  readonly sent: readonly ContextItemView[];
  readonly answers: ReadonlyMap<string, boolean>;
  readonly disabled: boolean;
  readonly onAnswer: ((stepId: string, confirmed: boolean) => void) | undefined;
  readonly onOpenComment: (comment: CommentItemView) => void;
  readonly onRevert: (() => void) | undefined;
}) {
  // While changes wait for the person, the question is drawn with them, not as the reply.
  const waiting = message.outcome === "awaitingConfirmation";

  const comment =
    message.kind === "comment"
      ? sent.find((item): item is CommentItemView => item.kind === "comment")
      : undefined;

  return (
    <div className="flex flex-col gap-2" data-turn-position={message.position}>
      {comment === undefined ? (
        <div className="max-w-[85%] self-end rounded-[10px] rounded-br-[3px] bg-accent px-2.5 py-2 text-xs whitespace-pre-wrap break-words text-onaccent">
          {message.text}
        </div>
      ) : (
        <CommentMessage
          comment={comment}
          text={message.text}
          onOpen={() => onOpenComment(comment)}
        />
      )}
      {message.kind === "request" && sent.length > 0 ? <SentItems items={sent} /> : null}
      <div className="self-stretch rounded-[10px] rounded-bl-[3px] border border-line bg-panel2 px-2.5 py-2 text-xs text-fg">
        <StepList steps={message.steps} answers={answers} disabled={disabled} onAnswer={onAnswer} />
        {waiting ? null : <div className="whitespace-pre-wrap break-words">{message.reply}</div>}
      </div>
      {onRevert ? (
        <button
          type="button"
          disabled={disabled}
          onClick={onRevert}
          className="m-0 h-7 cursor-pointer self-end rounded-[7px] border border-line bg-panel px-3 py-0 text-xs text-fg hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          Reverter
        </button>
      ) : null}
    </div>
  );
}

/** The question the person answers before the conversation is reverted to a message, or restarted. */
type Asking =
  | { readonly kind: "revert"; readonly message: ConversationMessageView }
  | { readonly kind: "new" };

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
  loading = false,
  demo,
  view,
  onShow,
}: {
  /** True in the page's placeholder: the panel reads nothing and sends nothing. */
  readonly loading?: boolean;
  readonly demo: boolean;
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
  // The question open now: a Reverter of a message, or a «Nova conversa». One at a time.
  const [asking, setAsking] = useState<Asking | null>(null);

  // Demo guests share one identity. Each send starts an independent turn on the server.
  // Only this panel holds the transcript, which goes away when the guest leaves the page.
  const [demoMessages, setDemoMessages] = useState<readonly ConversationMessageView[]>([]);
  const demoLog = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const log = demoLog.current;

    if (log) log.scrollTop = log.scrollHeight;
  }, [demoMessages, pendingText]);

  const conversation = useQuery({
    enabled: !demo && !loading,
    queryKey: ["assistantConversation"],
    queryFn: () => getConversation(),
  });

  // The unsent list a request sends with it: until it has loaded, the page does not send without it.
  const context = useQuery({
    enabled: !demo && !loading,
    queryKey: contextQueryKey,
    queryFn: () => contextOperations.load(),
  });

  // Until the conversation and the context are read, the panel keeps the heights it had last time on
  // this device. One that has none keeps the room of an empty conversation and shows only the message
  // box, so a conversation that turns out to have messages can still move that box once.
  const unread = !demo && (conversation.isPending || context.isPending);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    if (root.current === null || conversation.data === undefined || context.data === undefined)
      return;

    // A conversation with messages has no suggested requests: their height is then 0.
    rememberSizes("assistant", { suggestions: 0, ...sizesIn(root.current) });
  }, [conversation.data, context.data]);

  // A reply's view goes to the page when the person's view is still the one the request carried;
  // otherwise the person keeps theirs and the panel offers the result (PRD story 37).
  function showReply(
    reply: { readonly view: DiscoveryViewDto; readonly screen: Screen | null },
    sent: DiscoveryView,
  ) {
    const result: AssistantViewChange = {
      view: DiscoveryView.of(reply.view.search, reply.view.selection),
      screen: reply.screen,
    };

    // A reply that changed neither the view nor the screen has nothing to show or to offer.
    if (!changesWhatIsShown(result, sent) || !mounted.current) return;

    if (DiscoveryView.same(shown.current, sent)) void onShow(result);
    else setOfferedResult(result);
  }

  const send = useMutation({
    gcTime: demo ? 0 : undefined,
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
        showReply(response, variables.sent);
        setDraft("");
        setNotice(null);

        if (demo) {
          setDemoMessages((previous) => [...previous, response.message]);

          return;
        }

        // A request that settled an earlier change may have changed the data the page shows.
        for (const queryKey of dataKeysOf(staleAfterSend(response)))
          void queryClient.invalidateQueries({ queryKey });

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

      if (demo) return;

      // The request may have settled an earlier change before it refused the message.
      for (const queryKey of dataKeysOf(staleAfterSend(response)))
        void queryClient.invalidateQueries({ queryKey });
    },
    // Whatever the reply, the unsent list and the conversation are read again: the reply's cache
    // entry does not carry the items the request sent with it, so the server's copy is the one kept.
    onSettled: () => {
      if (demo) return;

      void queryClient.invalidateQueries({ queryKey: contextQueryKey });
      void queryClient.invalidateQueries({ queryKey: ["assistantConversation"] });
    },
    onError: (error, variables) => {
      setPendingText(null);
      setDraft(variables.text);

      // A refused send may have settled an earlier change first: the page shows what the server kept.
      if (!demo) {
        for (const queryKey of dataKeysOf(staleAfterFailedRequest()))
          void queryClient.invalidateQueries({ queryKey });
      }

      if (error instanceof Response && error.status === 409) {
        setNotice("A conversa foi atualizada por outro pedido. Tente novamente.");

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
      sent: DiscoveryView;
    }) =>
      confirmChanges({
        data: {
          answers: answersToSend(payload.message, payload.answers),
          view: viewDtoOf(payload.sent),
          position: payload.message.nextRunPosition,
        },
      }),
    onSuccess: (response, variables) => {
      setAnswers(new Map());
      setNotice(null);

      // The resumed request may have changed the view or opened a screen, as a send's reply does.
      showReply(response, variables.sent);

      // A confirmed change alters what the page shows, and the resumed request may write comments and
      // citations: the queries it makes stale are read again.
      for (const queryKey of staleAfterConfirm(response.message))
        void queryClient.invalidateQueries({ queryKey });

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

      // The page shows what the server kept, whatever the error.
      for (const queryKey of staleAfterFailedRequest())
        void queryClient.invalidateQueries({ queryKey });

      setNotice(
        error instanceof Response && error.status === 409
          ? "A conversa foi atualizada por outro pedido. Tente novamente."
          : "Houve um erro ao enviar a resposta ao assistente. O painel mostra o que ficou guardado.",
      );
    },
  });

  // Both reads of the conversation: the next position, and the context the page offers.
  // Returned from onSuccess, the mutation stays pending until both are fresh.
  function refreshConversation() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: contextQueryKey }),
      queryClient.invalidateQueries({ queryKey: ["assistantConversation"] }),
    ]);
  }

  // A reverted message's text goes back to the request field, so the person can send it again.
  const reverting = useMutation({
    mutationFn: (payload: { position: number }) => revert({ data: { position: payload.position } }),
    onSuccess: ({ text }) => {
      setDraft(text);
      setNotice(null);
      setAnswers(new Map());
      setOpened(null);
      setOfferedResult(null);

      return refreshConversation();
    },
    onError: (error) => {
      setNotice(
        error instanceof Response && error.status === 409
          ? "A conversa foi atualizada por outro pedido. Tente novamente."
          : "Não foi possível reverter a conversa.",
      );

      void refreshConversation();
    },
  });

  const starting = useMutation({
    mutationFn: () => newConversation(),
    onSuccess: () => {
      setNotice(null);
      setAnswers(new Map());
      setOpened(null);
      setOfferedResult(null);
      queryClient.setQueryData<ConversationView>(["assistantConversation"], (previous) => ({
        messages: [],
        sent: [],
        nextPosition: 1,
        summarizedThrough: null,
        mode: previous?.mode ?? "confirm",
      }));

      return refreshConversation();
    },
    onError: (error) => {
      setNotice(
        error instanceof Response && error.status === 409
          ? "A conversa foi atualizada por outro pedido. Tente novamente."
          : "Não foi possível começar uma nova conversa.",
      );

      void refreshConversation();
    },
  });

  const isWorking =
    send.isPending || confirm.isPending || reverting.isPending || starting.isPending;

  // Until the conversation is read, its next position is unknown: sending now would claim
  // position 1 and be refused with a conflict.
  const cannotSend =
    loading || isWorking || (!demo && (conversation.isPending || context.isPending));

  const saved = demo ? undefined : conversation.data;
  const messages = demo ? demoMessages : (saved?.messages ?? []);
  const nextPosition = saved?.nextPosition ?? 1;
  const summarizedThrough = saved?.summarizedThrough ?? null;

  // The items each message carried, by message: a request's attached context, or a comment message's comment.
  const sentByMessage = new Map(
    (saved?.sent ?? []).map((group) => [group.messageId, group.items] as const),
  );

  function answer(message: ConversationMessageView, stepId: string, confirmed: boolean) {
    const next = new Map(answers).set(stepId, confirmed);
    const pending = message.steps.filter((step) => step.confirmation === "pending");

    setAnswers(next);

    if (pending.every((step) => next.has(step.id)))
      confirm.mutate({ answers: next, message, sent: view });
  }

  function submit(text: string) {
    if (cannotSend) return;

    const trimmed = text.trim();

    if (trimmed.length === 0) {
      setNotice("Escreva um pedido antes de enviar.");

      return;
    }

    // The request carries the unsent items the person sees in the list above the conversation.
    const itemIds = demo ? [] : attachedItemIds(context.data);

    if (itemIds === undefined) {
      setNotice("O contexto ainda não carregou. Tente de novo.");

      return;
    }

    const refusal = tooManyItemsRefusal(itemIds.length);

    // Refused before it is sent: the text stays in the field, for the person to shorten the list.
    if (refusal !== null) {
      setNotice(refusal);

      return;
    }

    setNotice(null);
    setOfferedResult(null);
    setPendingText(trimmed);
    setDraft("");

    send.mutate({
      text: trimmed,
      position: nextPosition,
      sent: view,
      itemIds,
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

  function startConversation() {
    if (!demo) {
      setAsking({ kind: "new" });

      return;
    }

    send.reset();
    setDemoMessages([]);
    setNotice(null);
    setDraft("");
    setOfferedResult(null);
  }

  const showSuggestions =
    !unread && (demo || conversation.isSuccess) && messages.length === 0 && pendingText === null;

  return (
    <section
      ref={root}
      aria-label="Assistente"
      data-size-name="assistant"
      style={unread ? { height: rememberedHeight("assistant") } : undefined}
      className={`flex min-h-[26rem] flex-col overflow-hidden rounded-lg border border-line bg-panel lg:sticky lg:top-4 lg:max-h-[calc(100dvh-6rem)] ${demo ? "order-first lg:order-last" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-2 border-b border-line px-3 py-2.5">
        <h2 className="m-0 text-sm font-semibold text-fg">Assistente</h2>
        <button
          type="button"
          disabled={cannotSend || messages.length === 0}
          onClick={startConversation}
          className="m-0 h-7 shrink-0 cursor-pointer rounded-[7px] border border-line bg-panel px-3 py-0 text-xs text-fg hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          Nova conversa
        </button>
      </div>

      {showSuggestions ? (
        <SuggestedRequests disabled={cannotSend} onChoose={chooseSuggestion} />
      ) : null}

      {unread ? (
        <div
          className="shrink-0 overflow-hidden"
          style={{
            height: rememberedHeight("suggestions"),
            visibility: visibleIfRemembered("assistant"),
          }}
        >
          <SuggestedRequests disabled onChoose={chooseSuggestion} />
        </div>
      ) : null}

      {demo ? (
        <p className="m-0 px-3 py-2 text-xs text-muted">
          Demonstração com respostas programadas. Cada pedido é independente. A conversa desaparece
          ao sair da página.
        </p>
      ) : (
        <ContextList operations={contextOperations} loading={loading} unread={unread} />
      )}

      {asking === null ? null : (
        <ConfirmDelete
          message={
            asking.kind === "revert"
              ? "Vai reverter a conversa para esta mensagem e apagar as respostas e mensagens seguintes. As alterações de dados não são desfeitas."
              : "Vai apagar a conversa atual. O contexto por enviar mantém-se."
          }
          confirmLabel={asking.kind === "revert" ? "Reverter conversa" : "Nova conversa"}
          onConfirm={() => {
            if (asking.kind === "revert") reverting.mutate({ position: asking.message.position });
            else starting.mutate();

            setAsking(null);
          }}
          onCancel={() => setAsking(null)}
        />
      )}

      {opened === null ? null : <CommentViewer comment={opened} onClose={() => setOpened(null)} />}

      <div
        ref={demo ? demoLog : undefined}
        role="log"
        aria-label="Conversa"
        aria-live="polite"
        tabIndex={0}
        className="flex min-h-[16rem] flex-1 flex-col gap-2.5 overflow-auto p-3"
        style={unread ? { visibility: visibleIfRemembered("assistant") } : undefined}
      >
        {!demo && conversation.isError ? (
          <p role="alert" className="m-0 text-xs">
            Não foi possível carregar a conversa.
          </p>
        ) : null}

        {!demo && !unread && messages.length === 0 && pendingText === null ? (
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
              onAnswer={
                demo ? undefined : (stepId, confirmed) => answer(message, stepId, confirmed)
              }
              onOpenComment={setOpened}
              onRevert={demo ? undefined : () => setAsking({ kind: "revert", message })}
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
