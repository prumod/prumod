import { useState } from "react";
import type { ReactNode } from "react";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { facetOf, facets, paragraphsOf, quoteOf } from "./readingPrototypeDocument.js";
import type { Paragraph } from "./readingPrototypeDocument.js";
import { anchor, answerFor, Text, Title } from "./readingPrototypeReaders.js";

type Cite = {
  readonly label: string;
  readonly value: string;
  readonly concurso: number;
  readonly line?: number;
};

type Message = {
  readonly question: string;
  readonly answer: string;
  readonly cites: readonly Cite[];
};

type Suggestion = { readonly label: string; readonly reply: () => Message };

type Context = {
  readonly key: string;
  readonly kind: string;
  readonly name: string;
  readonly suggestions: readonly Suggestion[];
};

const card = "rounded-lg border border-line bg-panel";

const chip =
  "m-0 cursor-pointer rounded-full border border-line bg-panel2 px-2.5 py-1 text-xs text-fg hover:border-accent";

const noModel = "Protótipo: não há modelo ligado, por isso só as sugestões têm resposta.";

function factOf(concurso: PrototypeConcurso, label: string) {
  return concurso.factos.find((fact) => fact.label === label)?.value ?? "—";
}

function deadlineOf(concurso: PrototypeConcurso) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(factOf(concurso, "Prazo de entrega"));

  return match ? `${match[3]}${match[2]}${match[1]}` : "99999999";
}

function amountOf(concurso: PrototypeConcurso) {
  const digits = concurso.valor.replaceAll(/\D/g, "");

  return digits ? Number(digits) : -1;
}

function listContext(
  concursos: readonly PrototypeConcurso[],
  indexes: readonly number[],
  key: string,
  kind: string,
  name: string,
): Context {
  const entries = indexes.map((index) => ({ index, concurso: concursos[index] }));

  const reply = (
    question: string,
    answer: string,
    sorted: typeof entries,
    label: string,
  ): Message => ({
    question,
    answer,
    cites: sorted.map(({ index, concurso }) => ({
      concurso: index,
      label: concurso.titulo,
      value:
        label === "valor" ? concurso.valor : `Entrega: ${factOf(concurso, "Prazo de entrega")}`,
    })),
  });

  return {
    key,
    kind,
    name,
    suggestions: [
      {
        label: "Ordena por prazo de entrega",
        reply: () =>
          reply(
            "Ordena por prazo de entrega",
            "Do prazo mais antigo para o mais recente:",
            entries
              .toSorted((a, b) => deadlineOf(a.concurso).localeCompare(deadlineOf(b.concurso)))
              .slice(0, 4),
            "prazo",
          ),
      },
      {
        label: "Quais têm maior valor?",
        reply: () =>
          reply(
            "Quais têm maior valor?",
            "Por valor anunciado:",
            entries.toSorted((a, b) => amountOf(b.concurso) - amountOf(a.concurso)).slice(0, 4),
            "valor",
          ),
      },
    ],
  };
}

function concursoContext(
  concurso: PrototypeConcurso,
  index: number,
  paragraphs: readonly Paragraph[],
  line: Paragraph | undefined,
): Context {
  const cite = (paragraph: Paragraph): Cite => ({
    concurso: index,
    line: paragraph.id,
    label: paragraph.label,
    value: paragraph.value,
  });

  const about = facets
    .filter((facet) => paragraphs.some((paragraph) => facetOf(paragraph) === facet.key))
    .slice(0, 3)
    .map((facet) => ({
      label: facet.question,
      reply: () => {
        const found = answerFor(facet.key, facet.question, paragraphs);

        return { ...found, cites: found.cites.map(cite) };
      },
    }));

  return {
    key: `concurso ${concurso.titulo}`,
    kind: "Concurso aberto",
    name: concurso.titulo,
    suggestions: line
      ? [
          {
            label: "Explica esta linha",
            reply: () => ({
              question: `Explica: «${quoteOf(line)}»`,
              answer: noModel,
              cites: [cite(line)],
            }),
          },
        ]
      : about,
  };
}

function Panel({
  context,
  line,
  messages,
  onDropLine,
  onAsk,
  onCite,
}: {
  context: Context;
  line: Paragraph | undefined;
  messages: readonly Message[];
  onDropLine: () => void;
  onAsk: (message: Message) => void;
  onCite: (cite: Cite) => void;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        className="fixed right-3 bottom-32 z-30 max-w-[70vw] truncate rounded-full bg-accent px-4 py-2 text-xs font-semibold text-onaccent shadow-lg lg:hidden"
        onClick={() => setOpen(true)}
      >
        Perguntar · {context.kind}
      </button>
      <section
        aria-label="Assistente"
        className={`flex-col overflow-hidden border border-line bg-panel max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[70dvh] max-lg:rounded-t-2xl max-lg:shadow-lg lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:min-h-[26rem] lg:rounded-lg ${open ? "flex" : "hidden"}`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-2.5">
          <div className="min-w-0">
            <p className="m-0 text-xs text-muted">{context.kind}</p>
            <h2 className="m-0 line-clamp-2 text-sm font-semibold wrap-anywhere">{context.name}</h2>
          </div>
          <button className={`${chip} lg:hidden`} onClick={() => setOpen(false)}>
            Fechar
          </button>
        </div>
        <ol className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-3 text-sm">
          {messages.map((message, position) => (
            <li key={position} className="mb-5">
              <p className="m-0 mb-2 rounded-md bg-accent-soft px-2.5 py-1.5 font-semibold wrap-anywhere">
                {message.question}
              </p>
              <p className="m-0 mb-2">{message.answer}</p>
              <div className="grid grid-cols-1 gap-1.5">
                {message.cites.map((cite) => (
                  <button
                    key={`${cite.concurso} ${cite.line} ${cite.label}`}
                    className="m-0 block w-full rounded-md border border-line bg-panel px-2 py-1.5 text-left text-xs text-fg wrap-anywhere hover:border-accent"
                    onClick={() => {
                      setOpen(false);
                      onCite(cite);
                    }}
                  >
                    <span className="line-clamp-2 text-muted">{cite.label}</span>
                    <span className="block font-semibold">{cite.value}</span>
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ol>
        <div className="border-t border-line p-3">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {context.suggestions.map((suggestion) => (
              <button
                key={suggestion.label}
                className={chip}
                onClick={() => onAsk(suggestion.reply())}
              >
                {suggestion.label}
              </button>
            ))}
          </div>
          {line ? (
            <p className="m-0 mb-2 flex items-center gap-2 rounded-md border border-accent px-2 py-1 text-xs">
              <span className="min-w-0 flex-1 truncate">{quoteOf(line)}</span>
              <button aria-label="Retirar linha" className={chip} onClick={onDropLine}>
                ×
              </button>
            </p>
          ) : null}
          <form
            className="flex gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();

              if (text.trim() === "") return;

              onAsk({ question: text.trim(), answer: noModel, cites: [] });
              setText("");
            }}
          >
            <input
              aria-label="Pergunta"
              className="h-8 min-w-0 flex-1 rounded-[7px] border border-line bg-panel2 px-2.5 text-xs text-fg"
              placeholder={line ? "Perguntar sobre esta linha" : "Perguntar sobre o que está a ver"}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button className="m-0 rounded-[7px] bg-accent px-3 text-xs font-medium text-onaccent">
              Enviar
            </button>
          </form>
        </div>
      </section>
    </>
  );
}

export function ContextReader({
  concursos,
  surroundings,
}: {
  concursos: readonly PrototypeConcurso[];
  surroundings: ReactNode;
}) {
  const [opened, setOpened] = useState<number>();
  const [picked, setPicked] = useState<readonly number[]>([]);
  const [line, setLine] = useState<Paragraph>();
  const [active, setActive] = useState<number>();
  const [threads, setThreads] = useState<Readonly<Record<string, readonly Message[]>>>({});
  const concurso = opened === undefined ? undefined : concursos[opened];
  const paragraphs = concurso ? paragraphsOf(concurso) : [];

  const context =
    concurso && opened !== undefined
      ? concursoContext(concurso, opened, paragraphs, line)
      : picked.length > 0
        ? listContext(
            concursos,
            picked,
            `selecao ${picked.toSorted((a, b) => a - b).join(" ")}`,
            "Selecionados",
            `${picked.length} ${picked.length === 1 ? "concurso" : "concursos"}`,
          )
        : listContext(
            concursos,
            concursos.map((_, index) => index),
            "lista",
            "Lista",
            `${concursos.length} concursos dentro do raio`,
          );

  function open(index: number | undefined, at?: number) {
    setOpened(index);
    setLine(undefined);
    setActive(at);
    requestAnimationFrame(() => {
      const target = at === undefined ? "leitura" : anchor(at);

      document
        .getElementById(target)
        ?.scrollIntoView({ block: at === undefined ? "nearest" : "center" });
    });
  }

  return (
    <>
      <section className="min-w-0">
        {surroundings}
        <div id="leitura" className={`min-w-0 ${card}`}>
          {concurso ? (
            <article aria-label="Leitura" className="p-6">
              <button className={`${chip} mb-4`} onClick={() => open(undefined)}>
                ← Voltar à lista
              </button>
              <Title concurso={concurso} />
              <Text
                paragraphs={paragraphs}
                active={line?.id ?? active}
                marks={[]}
                onPick={(paragraph) => setLine(line?.id === paragraph.id ? undefined : paragraph)}
              />
            </article>
          ) : (
            <ul aria-label="Resultados" className="m-0 list-none p-0">
              {concursos.map((each, index) => (
                <li key={each.titulo} className="flex items-start gap-3 border-b border-line p-3">
                  <input
                    type="checkbox"
                    className="m-0 mt-0.5 h-4 w-4 shrink-0"
                    aria-label={`Selecionar ${each.titulo}`}
                    checked={picked.includes(index)}
                    onChange={() =>
                      setPicked(
                        picked.includes(index)
                          ? picked.filter((other) => other !== index)
                          : [...picked, index],
                      )
                    }
                  />
                  <button
                    className="m-0 block min-w-0 flex-1 bg-transparent p-0 text-left text-sm text-fg"
                    onClick={() => open(index)}
                  >
                    <span className="line-clamp-3 font-semibold wrap-anywhere">{each.titulo}</span>
                    <span className="mt-1 block text-xs text-muted">
                      {each.valor} · {each.concelho} · Entrega: {factOf(each, "Prazo de entrega")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <Panel
        context={context}
        line={line}
        messages={threads[context.key] ?? []}
        onDropLine={() => setLine(undefined)}
        onAsk={(message) =>
          setThreads({ ...threads, [context.key]: [...(threads[context.key] ?? []), message] })
        }
        onCite={(cite) => open(cite.concurso, cite.line)}
      />
    </>
  );
}
