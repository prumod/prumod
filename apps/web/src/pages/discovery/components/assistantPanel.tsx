import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActor } from "@xstate/react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { StepOutcome } from "../../../shared/actions/actions.js";
import type { DiscoveryView } from "../../../shared/modules/discovery/discovery.js";
import type {
  CommentItemView,
  ContextItemView,
  ConversationMessageView,
  ConversationStepView,
  DataChangeView,
} from "../modules/assistant/assistant.js";
import { getConversation } from "../modules/assistant/useCases/getConversation/getConversation.controller.js";
import { attachedItemIds } from "./assistantAnswers.js";
import { createAssistantPanelMachine, type AssistantViewChange } from "./assistantPanelMachine.js";
import { assistantPanelRequests } from "./assistantPanelRequests.js";
import { ConfirmDelete } from "./context/confirmDelete.js";
import { contextOperations } from "./context/contextOperations.js";
import { ContextList, contextQueryKey } from "./context/contextList.js";
import { CommentMessage, SentItems } from "./sentItems.js";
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

/**
 * Assistant panel starting from initial-visual's `.pa` / `.chat` / `.steps` / `.comp` layout
 * (PRD stories 33, 36 and 38): shows each message, its executed steps before the reply, and «a
 * trabalhar…» while the server runs. A request carries the view the page shows; a reply's view
 * goes to `onShow` when the person has not changed theirs meanwhile (PRD story 37). Otherwise the
 * person keeps theirs and the panel offers «Mostrar o resultado do assistente».
 */
export function AssistantPanel({
  demo,
  view,
  onShow,
}: {
  readonly demo: boolean;
  readonly view: DiscoveryView;
  readonly onShow: (result: AssistantViewChange) => void | Promise<void>;
}) {
  const queryClient = useQueryClient();

  const [machine] = useState(() =>
    createAssistantPanelMachine(assistantPanelRequests(queryClient)),
  );

  const [snapshot, send, actor] = useActor(machine, { input: { demo, view } });

  const { draft, notice, pendingText, answers, opened, asking, offered, demoMessages } =
    snapshot.context;

  // What the page shows when a reply arrives, not what it showed when the request left. Sent before
  // the browser paints, so a reply that lands right after a change of the page reads that change.
  useLayoutEffect(() => {
    send({ type: "view.change", view });
  }, [send, view]);

  useEffect(() => {
    const showing = actor.on("show", (event) => void onShow(event.result));

    return () => showing.unsubscribe();
  }, [actor, onShow]);

  const demoLog = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const log = demoLog.current;

    if (log) log.scrollTop = log.scrollHeight;
  }, [demoMessages, pendingText]);

  const conversation = useQuery({
    enabled: !demo,
    queryKey: ["assistantConversation"],
    queryFn: () => getConversation(),
  });

  // The unsent list a request sends with it: until it has loaded, the page does not send without it.
  const context = useQuery({
    enabled: !demo,
    queryKey: contextQueryKey,
    queryFn: () => contextOperations.load(),
  });

  const isWorking = !snapshot.matches("idle");

  // Until the conversation is read, its next position is unknown: sending now would claim
  // position 1 and be refused with a conflict.
  const cannotSend = isWorking || (!demo && (conversation.isPending || context.isPending));
  const saved = demo ? undefined : conversation.data;
  const messages = demo ? demoMessages : (saved?.messages ?? []);
  const nextPosition = saved?.nextPosition ?? 1;
  const summarizedThrough = saved?.summarizedThrough ?? null;

  // The items each message carried, by message: a request's attached context, or a comment message's comment.
  const sentByMessage = new Map(
    (saved?.sent ?? []).map((group) => [group.messageId, group.items] as const),
  );

  function submit(text: string) {
    if (cannotSend) return;

    // The request carries the unsent items the person sees in the list above the conversation.
    send({
      type: "submit",
      text,
      position: nextPosition,
      itemIds: demo ? [] : attachedItemIds(context.data),
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(draft);
  }

  // What choosing a suggested request does (decision #267-2, as initial-visual does): it is sent at
  // once. To fill the request field instead, send `draft.change` here.
  function chooseSuggestion(text: string) {
    submit(text);
  }

  function startConversation() {
    send(demo ? { type: "demo.reset" } : { type: "ask.new" });
  }

  const showSuggestions =
    (demo || conversation.isSuccess) && messages.length === 0 && pendingText === null;

  return (
    <section
      aria-label="Assistente"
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

      {demo ? (
        <p className="m-0 px-3 py-2 text-xs text-muted">
          Demonstração com respostas programadas. Cada pedido é independente. A conversa desaparece
          ao sair da página.
        </p>
      ) : (
        <ContextList operations={contextOperations} />
      )}

      {asking === null ? null : (
        <ConfirmDelete
          message={
            asking.kind === "revert"
              ? "Vai reverter a conversa para esta mensagem e apagar as respostas e mensagens seguintes. As alterações de dados não são desfeitas."
              : "Vai apagar a conversa atual. O contexto por enviar mantém-se."
          }
          confirmLabel={asking.kind === "revert" ? "Reverter conversa" : "Nova conversa"}
          onConfirm={() => send({ type: "ask.confirm" })}
          onCancel={() => send({ type: "ask.cancel" })}
        />
      )}

      {opened === null ? null : (
        <CommentViewer comment={opened} onClose={() => send({ type: "comment.close" })} />
      )}

      <div
        ref={demo ? demoLog : undefined}
        role="log"
        aria-label="Conversa"
        aria-live="polite"
        tabIndex={0}
        className="flex min-h-[16rem] flex-1 flex-col gap-2.5 overflow-auto p-3"
      >
        {!demo && conversation.isError ? (
          <p role="alert" className="m-0 text-xs">
            Não foi possível carregar a conversa.
          </p>
        ) : null}

        {!demo && messages.length === 0 && pendingText === null ? (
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
                demo
                  ? undefined
                  : (stepId, confirmed) => send({ type: "answer", message, stepId, confirmed })
              }
              onOpenComment={(comment) => send({ type: "comment.open", comment })}
              onRevert={
                demo ? undefined : () => send({ type: "ask.revert", position: message.position })
              }
            />
            {message.position === summarizedThrough ? <SummaryNote /> : null}
          </Fragment>
        ))}

        {pendingText !== null || snapshot.matches("confirming") ? (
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
            onClick={() => send({ type: "offer.take" })}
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
            onChange={(event) => send({ type: "draft.change", text: event.target.value })}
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
