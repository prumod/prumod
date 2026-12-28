import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { facetOf, facets, paragraphsOf, quoteOf } from "./readingPrototypeDocument.js";
import type { Facet, Paragraph } from "./readingPrototypeDocument.js";

export type Reader = "D" | "E" | "F" | "G";

type Message = {
  readonly question: string;
  readonly answer: string;
  readonly cites: readonly Paragraph[];
};

const card = "rounded-lg border border-line bg-panel";

const chip =
  "m-0 cursor-pointer rounded-full border border-line bg-panel2 px-2.5 py-1 text-xs text-fg hover:border-accent";

const maxCites = 5;

function anchor(id: number) {
  return `linha-${id}`;
}

function answerFor(facet: Facet, question: string, paragraphs: readonly Paragraph[]): Message {
  const found = paragraphs.filter((paragraph) => facetOf(paragraph) === facet);
  const hidden = found.length - maxCites;

  if (found.length === 0) return { question, answer: "O anúncio não indica.", cites: [] };

  return {
    question,
    answer:
      hidden > 0
        ? `O anúncio tem ${found.length} linhas sobre isto. Mostro ${maxCites}.`
        : "Segundo o anúncio:",
    cites: found.slice(0, maxCites),
  };
}

function Citation({
  number,
  paragraph,
  onShow,
}: {
  number: number;
  paragraph: Paragraph;
  onShow: (id: number) => void;
}) {
  return (
    <button
      className="group relative m-0 block w-full rounded-md border border-line bg-panel px-2 py-1.5 text-left text-xs text-fg wrap-anywhere hover:border-accent"
      title={quoteOf(paragraph)}
      onClick={() => onShow(paragraph.id)}
    >
      <span className="mr-1.5 font-semibold text-accent">[{number}]</span>
      <span className="text-muted">{paragraph.label} </span>
      <span className="line-clamp-3 font-semibold group-hover:line-clamp-none">
        {paragraph.value}
      </span>
    </button>
  );
}

function Chat({
  paragraphs,
  messages,
  attached,
  open,
  onOpen,
  onAsk,
  onShow,
}: {
  paragraphs: readonly Paragraph[];
  messages: readonly Message[];
  attached: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  onAsk: (message: Message) => void;
  onShow: (id: number) => void;
}) {
  const log = useRef<HTMLOListElement>(null);

  const suggested = facets.filter((facet) =>
    paragraphs.some((paragraph) => facetOf(paragraph) === facet.key),
  );

  useEffect(() => {
    const last = log.current?.lastElementChild;

    if (last instanceof HTMLElement && log.current) log.current.scrollTop = last.offsetTop;
  }, [messages.length]);

  return (
    <>
      <button
        className="fixed right-3 bottom-32 z-30 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-onaccent shadow-lg lg:hidden"
        onClick={() => onOpen(true)}
      >
        {attached ? "Perguntar sobre a seleção" : "Perguntar"}
      </button>
      <section
        aria-label="Assistente"
        className={`flex-col overflow-hidden border border-line bg-panel max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[70dvh] max-lg:rounded-t-2xl max-lg:shadow-lg lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:min-h-[26rem] lg:rounded-lg ${open ? "flex" : "hidden"}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
          <h2 className="m-0 text-sm font-semibold">Perguntar sobre este anúncio</h2>
          <button className={`${chip} lg:hidden`} onClick={() => onOpen(false)}>
            Fechar
          </button>
        </div>
        <ol ref={log} className="relative m-0 min-h-0 flex-1 list-none overflow-y-auto p-3 text-sm">
          {messages.map((message, index) => (
            <li key={index} className="mb-5">
              <p className="m-0 mb-2 rounded-md bg-accent-soft px-2.5 py-1.5 font-semibold wrap-anywhere">
                {message.question}
              </p>
              <p className="m-0 mb-2">{message.answer}</p>
              <div className="grid grid-cols-1 gap-1.5">
                {message.cites.map((paragraph, cite) => (
                  <Citation
                    key={paragraph.id}
                    number={cite + 1}
                    paragraph={paragraph}
                    onShow={onShow}
                  />
                ))}
              </div>
            </li>
          ))}
        </ol>
        <div className="border-t border-line p-3">
          {attached ? (
            <div className="mb-2 rounded-md border border-accent px-2.5 py-1.5 text-xs">
              <p className="m-0 mb-1.5 line-clamp-3 wrap-anywhere">«{attached}»</p>
              <button
                className={chip}
                onClick={() =>
                  onAsk({
                    question: `Explica isto: «${attached}»`,
                    answer: "Protótipo: não há modelo ligado. O excerto seguiria com a pergunta.",
                    cites: paragraphs
                      .filter((paragraph) => quoteOf(paragraph).includes(attached))
                      .slice(0, 1),
                  })
                }
              >
                Explicar este excerto
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {suggested.map((facet) => (
              <button
                key={facet.key}
                className={chip}
                onClick={() => onAsk(answerFor(facet.key, facet.question, paragraphs))}
              >
                {facet.question}
              </button>
            ))}
          </div>
          <p className="mt-2 mb-0 text-xs text-muted">
            Respostas fixas de protótipo, com as linhas do próprio anúncio.
          </p>
        </div>
      </section>
    </>
  );
}

function Title({ concurso }: { concurso: PrototypeConcurso }) {
  const size = concurso.titulo.length > 120 ? "text-xl" : "text-3xl";

  return (
    <div className="mb-4 border-b border-line pb-4">
      <p className="m-0 text-xs font-semibold text-accent">
        {concurso.valor} · {concurso.distancia} · {concurso.concelho}
      </p>
      <h2 className={`mt-2 mb-0 leading-tight font-semibold wrap-anywhere ${size}`}>
        {concurso.titulo}
      </h2>
    </div>
  );
}

function Text({
  paragraphs,
  active,
  marks,
  action,
}: {
  paragraphs: readonly Paragraph[];
  active: number | undefined;
  marks: readonly Facet[];
  action?: (paragraph: Paragraph) => ReactNode;
}) {
  return (
    <div className="max-w-[46rem] text-base leading-relaxed wrap-anywhere">
      {paragraphs.map((paragraph) => {
        const facet = facets.find((each) => each.key === facetOf(paragraph));
        const mark = facet && marks.includes(facet.key) ? facet.mark : "";
        const shown = active === paragraph.id ? "outline-2 outline-accent bg-accent-soft" : mark;

        return paragraph.heading ? (
          <h3 key={paragraph.id} id={anchor(paragraph.id)} className="mt-7 mb-2 text-sm text-muted">
            {paragraph.value}
          </h3>
        ) : (
          <div
            key={paragraph.id}
            id={anchor(paragraph.id)}
            className={`flex scroll-mt-24 items-start gap-2 rounded-sm px-2 py-0.5 ${shown}`}
          >
            <p className="m-0 min-w-0 flex-1">
              {paragraph.label ? <span className="text-muted">{paragraph.label}: </span> : null}
              <span className={facet ? "font-semibold" : ""}>{paragraph.value}</span>
              {mark ? (
                <span className="ml-2 text-xs font-semibold text-muted">{facet?.name}</span>
              ) : null}
            </p>
            {action?.(paragraph)}
          </div>
        );
      })}
    </div>
  );
}

function FindPane({
  paragraphs,
  saved,
  onShow,
}: {
  paragraphs: readonly Paragraph[];
  saved: readonly number[];
  onShow: (id: number) => void;
}) {
  const [term, setTerm] = useState("prazo");
  const wanted = term.trim().toLocaleLowerCase("pt-PT");

  const hits = wanted
    ? paragraphs.filter((paragraph) =>
        quoteOf(paragraph).toLocaleLowerCase("pt-PT").includes(wanted),
      )
    : [];

  const jump = (paragraph: Paragraph) => (
    <button
      key={paragraph.id}
      className="m-0 block w-full rounded-none border-b border-line bg-transparent px-1 py-1.5 text-left text-xs text-fg wrap-anywhere hover:bg-panel2"
      onClick={() => onShow(paragraph.id)}
    >
      <span className="line-clamp-2">{quoteOf(paragraph)}</span>
    </button>
  );

  return (
    <aside
      aria-label="Encontrar no anúncio"
      className={`overflow-y-auto p-3 max-xl:max-h-80 ${card}`}
    >
      <input
        aria-label="Procurar no anúncio"
        className="h-8 w-full rounded-[7px] border border-line bg-panel2 px-2.5 text-xs text-fg"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {facets.map((facet) => (
          <button key={facet.key} className={chip} onClick={() => setTerm(facet.term)}>
            {facet.name}
          </button>
        ))}
      </div>
      <h3 className="mt-4 mb-1 text-xs text-muted">{hits.length} resultados</h3>
      {hits.map(jump)}
      {saved.length > 0 ? (
        <>
          <h3 className="mt-4 mb-1 text-xs text-muted">Guardados</h3>
          {paragraphs.filter((paragraph) => saved.includes(paragraph.id)).map(jump)}
        </>
      ) : null}
      <h3 className="mt-4 mb-1 text-xs text-muted">Secções</h3>
      {paragraphs.filter((paragraph) => paragraph.heading).map(jump)}
    </aside>
  );
}

function SkimBar({
  paragraphs,
  marks,
  active,
  onMarks,
  onShow,
}: {
  paragraphs: readonly Paragraph[];
  marks: readonly Facet[];
  active: number | undefined;
  onMarks: (marks: readonly Facet[]) => void;
  onShow: (id: number) => void;
}) {
  const marked = paragraphs.filter((paragraph) => {
    const facet = facetOf(paragraph);

    return facet !== undefined && marks.includes(facet);
  });

  const next = marked.find((paragraph) => paragraph.id > (active ?? -1)) ?? marked[0];

  return (
    <div className="sticky top-0 z-20 -mx-2 mb-4 flex flex-wrap items-center gap-1.5 border-b border-line bg-panel px-2 py-2">
      {facets.map((facet) => {
        const count = paragraphs.filter((paragraph) => facetOf(paragraph) === facet.key).length;
        const on = marks.includes(facet.key);

        return count === 0 ? null : (
          <button
            key={facet.key}
            aria-pressed={on}
            className={`${chip} ${on ? "border-accent font-semibold" : "opacity-60"}`}
            onClick={() =>
              onMarks(on ? marks.filter((key) => key !== facet.key) : [...marks, facet.key])
            }
          >
            {facet.name} · {count}
          </button>
        );
      })}
      <button
        className={`${chip} ml-auto`}
        disabled={next === undefined}
        onClick={() => next && onShow(next.id)}
      >
        Próximo destaque ↓
      </button>
    </div>
  );
}

export function ReadingReader({
  reader,
  concurso,
  listing,
  heading,
  assistant,
}: {
  reader: Reader;
  concurso: PrototypeConcurso;
  listing: ReactNode;
  heading: ReactNode;
  assistant: ReactNode;
}) {
  const [active, setActive] = useState<number>();
  const [messages, setMessages] = useState<readonly Message[]>([]);
  const [sheet, setSheet] = useState(false);
  const [attached, setAttached] = useState("");
  const [saved, setSaved] = useState<readonly number[]>([]);
  const [marks, setMarks] = useState<readonly Facet[]>(facets.map((facet) => facet.key));
  const paragraphs = paragraphsOf(concurso);

  function show(id: number) {
    setActive(id);
    setSheet(false);
    document.getElementById(anchor(id))?.scrollIntoView({ block: "center" });
  }

  function attach(excerpt: string) {
    setAttached(excerpt);
    setSheet(true);
  }

  function attachSelection() {
    const selection = window.getSelection()?.toString().trim() ?? "";

    if (reader === "F" && selection.length > 3) setAttached(selection);
  }

  function toggleSaved(id: number) {
    setSaved(saved.includes(id) ? saved.filter((each) => each !== id) : [...saved, id]);
  }

  const action = {
    D: undefined,
    E: (paragraph: Paragraph) => (
      <button
        aria-label="Guardar linha"
        aria-pressed={saved.includes(paragraph.id)}
        className="m-0 bg-transparent px-1 text-sm text-muted aria-pressed:text-accent"
        onClick={() => toggleSaved(paragraph.id)}
      >
        {saved.includes(paragraph.id) ? "★" : "☆"}
      </button>
    ),
    F: (paragraph: Paragraph) => (
      <button className={chip} onClick={() => attach(quoteOf(paragraph))}>
        Perguntar
      </button>
    ),
    G: undefined,
  }[reader];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <section className="min-w-0">
        {heading}
        <div
          className={`grid grid-cols-1 gap-4 xl:items-start ${reader === "F" || reader === "G" ? "xl:grid-cols-[16rem_minmax(0,1fr)]" : "xl:grid-cols-[17rem_minmax(0,1fr)]"}`}
        >
          <div className="min-w-0 wrap-anywhere xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto">
            {reader === "E" ? (
              <>
                <details className="mb-2">
                  <summary className="cursor-pointer text-xs font-semibold">
                    Outros concursos
                  </summary>
                  {listing}
                </details>
                <FindPane paragraphs={paragraphs} saved={saved} onShow={show} />
              </>
            ) : (
              listing
            )}
          </div>
          <article
            aria-label="Leitura"
            className={`min-w-0 p-6 ${card}`}
            onMouseUp={attachSelection}
            onTouchEnd={attachSelection}
          >
            <Title concurso={concurso} />
            {reader === "G" ? (
              <SkimBar
                paragraphs={paragraphs}
                marks={marks}
                active={active}
                onMarks={setMarks}
                onShow={show}
              />
            ) : null}
            <Text
              paragraphs={paragraphs}
              active={active}
              marks={reader === "G" ? marks : []}
              action={action}
            />
          </article>
        </div>
      </section>
      {reader === "G" ? (
        assistant
      ) : (
        <Chat
          paragraphs={paragraphs}
          messages={messages}
          attached={attached}
          open={sheet}
          onOpen={setSheet}
          onAsk={(message) => {
            setMessages([...messages, message]);
            setAttached("");
          }}
          onShow={show}
        />
      )}
    </div>
  );
}
