import { useLayoutEffect, useRef, useState } from "react";
import type { ConcursoGroup } from "../../../shared/modules/discovery/discovery.js";
import { demoAnswer, demoQuestions } from "./demoAnswer.js";

type Exchange = { id: number; question: string; answer: string };

export function DemoAssistant({ groups }: { readonly groups: readonly ConcursoGroup[] }) {
  const [draft, setDraft] = useState("");
  const [history, setHistory] = useState<Exchange[]>([]);
  const nextId = useRef(0);
  const log = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = log.current;

    if (element) element.scrollTop = element.scrollHeight;
  }, [history]);

  function ask(text: string) {
    const question = text.trim();

    if (!question) return;

    const exchange = { id: nextId.current++, question, answer: demoAnswer(question, groups) };

    setHistory((previous) => [...previous.slice(-19), exchange]);
    setDraft("");
  }

  return (
    <section
      aria-label="Assistente"
      className="order-first flex min-w-0 flex-col gap-3 lg:order-last rounded-lg border border-line bg-panel p-3 text-sm lg:sticky lg:top-4 lg:max-h-[calc(100dvh-6rem)]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-sm font-semibold">Assistente</h2>
        <button
          type="button"
          className="m-0 rounded-md border border-line bg-panel px-2 py-1 text-xs text-fg disabled:opacity-60"
          disabled={!history.length && !draft}
          onClick={() => {
            setHistory([]);
            setDraft("");
          }}
        >
          Nova conversa
        </button>
      </div>
      <p className="m-0 text-xs text-muted">
        Demonstração sem IA. As respostas usam os resultados filtrados. A conversa desaparece ao
        recarregar a página.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {demoQuestions.map((question) => (
          <button
            key={question}
            type="button"
            onClick={() => ask(question)}
            className="m-0 rounded-md border border-line bg-panel2 px-2 py-1 text-left text-xs text-fg hover:border-accent"
          >
            {question}
          </button>
        ))}
      </div>
      <div
        ref={log}
        role="log"
        aria-label="Conversa"
        className="max-h-80 space-y-3 overflow-y-auto [overflow-wrap:anywhere]"
      >
        {history.map(({ id, question, answer }) => (
          <div key={id}>
            <p className="m-0 ml-6 rounded-lg bg-panel2 p-2">{question}</p>
            <p className="m-0 mt-2">{answer}</p>
          </div>
        ))}
      </div>
      <form
        className="m-0 flex max-w-none gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          ask(draft);
        }}
      >
        <input
          aria-label="Mensagem"
          placeholder="Pergunte sobre a lista…"
          autoComplete="off"
          maxLength={500}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-line bg-panel2 px-2 text-sm text-fg"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="m-0 rounded-md bg-accent px-3 py-2 text-xs text-onaccent disabled:opacity-60"
        >
          Enviar
        </button>
      </form>
    </section>
  );
}
