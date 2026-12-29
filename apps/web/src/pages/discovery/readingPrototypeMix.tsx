import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useState } from "react";
import type { ReactNode } from "react";
import { Assistant, CollapsedFilters, Heading, Profile } from "./readingPrototype.js";
import { concursoViews } from "./readingPrototypeConcursos.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { entryAnchor } from "./readingPrototypeLists.js";
import { mixDatasets } from "./readingPrototypeMixData.js";
import { tables } from "./readingPrototypeTables.js";

const route = getRouteApi("/prototype/mix");

type TableKey = keyof typeof tables;

type ConcursoKey = keyof typeof concursoViews;

type ScreenKey = keyof typeof screens;

type ScreenProps = {
  readonly concursos: readonly PrototypeConcurso[];
  readonly table: TableKey;
  readonly view: ConcursoKey;
  readonly chosen: number | undefined;
  readonly other: number | undefined;
  readonly open: boolean;
  readonly onOpen: (index: number) => void;
  readonly onClose: () => void;
  readonly chat: boolean;
  readonly onHideChat: () => void;
  readonly expanded: ReadonlySet<string>;
  readonly onExpand: (titulos: ReadonlySet<string>) => void;
};

const card = "rounded-lg border border-line bg-panel";

const linkButton = "m-0 bg-transparent p-0 text-sm text-accent hover:underline";

const concursoAnchor = "concurso";

const assistantAnchor = "assistente";

const showChatButton = "mostrar-assistente";

const hideChatButton = "esconder-assistente";

function reveal(id: string, limit: number) {
  requestAnimationFrame(() => {
    const target = document.getElementById(id);
    const top = target?.getBoundingClientRect().top ?? 0;

    if (top < 0 || top > window.innerHeight * limit) target?.scrollIntoView();
  });
}

function Surroundings() {
  return (
    <div className="md:group-has-[[data-page-scroll]]/page:sticky md:group-has-[[data-page-scroll]]/page:left-6 md:group-has-[[data-page-scroll]]/page:w-[calc(min(100vw,96rem)-4rem)] lg:group-has-[[data-page-scroll]]/page:group-data-[chat]/page:w-[calc(min(100vw,96rem)-29rem)]">
      <Heading />
      <Profile />
      <CollapsedFilters />
    </div>
  );
}

function WithAssistant({
  screen,
  beside = false,
  children,
}: {
  screen: ScreenProps;
  beside?: boolean;
  children: ReactNode;
}) {
  const columns = beside
    ? "md:grid-cols-[minmax(0,1fr)_var(--assistant)] md:items-start"
    : "lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start";

  return (
    <div
      data-chat={screen.chat || undefined}
      className={`group/page grid grid-cols-1 gap-4 md:has-[[data-page-scroll]]:w-max md:has-[[data-page-scroll]]:min-w-full ${screen.chat ? columns : ""}`}
    >
      <div className="min-w-0">{children}</div>
      {screen.chat ? (
        <div
          id={assistantAnchor}
          className={`${beside ? "min-w-0 md:sticky md:top-4" : "min-w-0 lg:sticky lg:top-4"} md:group-has-[[data-page-scroll]]/page:sticky md:group-has-[[data-page-scroll]]/page:left-6 md:group-has-[[data-page-scroll]]/page:w-[calc(min(100vw,96rem)-4rem)] lg:group-has-[[data-page-scroll]]/page:right-0 lg:group-has-[[data-page-scroll]]/page:left-auto lg:group-has-[[data-page-scroll]]/page:top-0 lg:group-has-[[data-page-scroll]]/page:z-30 lg:group-has-[[data-page-scroll]]/page:h-dvh lg:group-has-[[data-page-scroll]]/page:w-auto lg:group-has-[[data-page-scroll]]/page:bg-canvas lg:group-has-[[data-page-scroll]]/page:px-4 lg:group-has-[[data-page-scroll]]/page:pt-4`}
        >
          <Assistant onHide={screen.onHideChat} />
        </div>
      ) : null}
    </div>
  );
}

function ConcursoTable({
  screen,
  selected,
  detail,
}: {
  screen: ScreenProps;
  selected: readonly (number | undefined)[];
  detail?: ReactNode;
}) {
  const { Table } = tables[screen.table];

  return (
    <section
      aria-label="Resultados"
      className="min-w-0 [overflow-anchor:none] [&_[id^=resultado-]]:scroll-mt-10"
    >
      <p className="m-0 mb-3 text-muted">{screen.concursos.length} concursos</p>
      <Table
        entries={screen.concursos.map((concurso, index) => ({ concurso, index }))}
        selected={selected.filter((index) => index !== undefined)}
        detail={detail}
        expanded={screen.expanded}
        onExpand={screen.onExpand}
        onOpen={screen.onOpen}
      />
    </section>
  );
}

function Concurso({
  screen,
  index,
  anchor = concursoAnchor,
  frame = card,
}: {
  screen: ScreenProps;
  index: number;
  anchor?: string;
  frame?: string;
}) {
  const { View } = concursoViews[screen.view];

  return (
    <article
      id={anchor}
      aria-label="Concurso"
      data-index={index}
      className={`min-w-0 scroll-mt-4 p-5 sm:p-8 ${frame}`}
    >
      <div className="@container">
        <View concurso={screen.concursos[index]} concursos={screen.concursos} />
      </div>
    </article>
  );
}

function Separate(screen: ScreenProps) {
  const { chosen, open } = screen;

  return (
    <WithAssistant screen={screen}>
      <Surroundings />
      {open && chosen !== undefined ? (
        <>
          <button className={`mb-3 ${linkButton}`} onClick={screen.onClose}>
            ← Voltar à lista
          </button>
          <Concurso screen={screen} index={chosen} />
        </>
      ) : (
        <ConcursoTable screen={screen} selected={[chosen]} />
      )}
    </WithAssistant>
  );
}

function SideBySide(screen: ScreenProps) {
  const { chosen = 0, open } = screen;

  return (
    <WithAssistant screen={screen}>
      <Surroundings />
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-[minmax(0,11fr)_minmax(0,10fr)] @4xl:items-start">
          <div className={open ? "@max-4xl:hidden" : ""}>
            <ConcursoTable screen={screen} selected={[chosen]} />
          </div>
          <div className={`min-w-0 @4xl:sticky @4xl:top-4 ${open ? "" : "@max-4xl:hidden"}`}>
            <button className={`mb-3 @4xl:hidden ${linkButton}`} onClick={screen.onClose}>
              ← Voltar à lista
            </button>
            <div
              key={chosen}
              className="@4xl:max-h-[calc(100dvh-5rem)] @4xl:overflow-y-auto @4xl:rounded-lg"
            >
              <Concurso screen={screen} index={chosen} />
            </div>
          </div>
        </div>
      </div>
    </WithAssistant>
  );
}

function InRow(screen: ScreenProps) {
  const { chosen, open } = screen;

  return (
    <WithAssistant screen={screen}>
      <Surroundings />
      <ConcursoTable
        screen={screen}
        selected={[chosen]}
        detail={
          open && chosen !== undefined ? (
            <div className="border-l-4 border-accent">
              <Concurso screen={screen} index={chosen} frame="bg-panel" />
              <p className="m-0 px-5 pb-6 sm:px-8">
                <button className={linkButton} onClick={screen.onClose}>
                  ↑ Fechar e voltar à linha
                </button>
              </p>
            </div>
          ) : null
        }
      />
    </WithAssistant>
  );
}

function useEscape(onEscape: () => void) {
  const closeOnEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") onEscape();
  });

  useEffect(() => {
    window.addEventListener("keydown", closeOnEscape);

    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);
}

function Drawer(screen: ScreenProps) {
  const { chosen, open } = screen;

  useEscape(screen.onClose);

  return (
    <WithAssistant screen={screen}>
      <Surroundings />
      <ConcursoTable screen={screen} selected={[chosen]} />
      {open && chosen !== undefined ? (
        <aside
          key={chosen}
          aria-label="Concurso aberto"
          className="fixed inset-y-0 right-0 z-20 w-full overflow-y-auto overscroll-contain border-l border-line bg-panel pb-24 shadow-2xl lg:w-[56rem] lg:max-w-[66vw]"
        >
          <div className="sticky top-0 z-10 border-b border-line bg-panel px-5 py-3 sm:px-8">
            <button className={linkButton} onClick={screen.onClose}>
              Fechar ×
            </button>
          </div>
          <Concurso screen={screen} index={chosen} frame="" />
        </aside>
      ) : null}
    </WithAssistant>
  );
}

function Compare(screen: ScreenProps) {
  const { concursos, chosen = 0 } = screen;
  const other = screen.other ?? (chosen === 0 ? 1 : 0);

  return (
    <WithAssistant screen={screen}>
      <Surroundings />
      <div className="max-h-[42dvh] overflow-y-auto rounded-lg">
        <ConcursoTable screen={screen} selected={[chosen, other]} />
      </div>
      <p className="m-0 mt-5 mb-3 max-w-none text-sm text-muted">
        A linha que escolher aparece em primeiro. A anterior passa para o lado.
      </p>
      <div className="@container">
        <div
          role="region"
          aria-label="Dois concursos"
          className="flex snap-x snap-mandatory items-start gap-4 overflow-x-auto @4xl:grid @4xl:grid-cols-2 @4xl:overflow-visible"
        >
          {[chosen, other].map((index, position) => (
            <div
              key={concursos[index].titulo}
              className="w-[90%] shrink-0 snap-start @4xl:w-auto @4xl:min-w-0"
            >
              <Concurso
                screen={screen}
                index={index}
                anchor={position === 0 ? concursoAnchor : "concurso-anterior"}
              />
            </div>
          ))}
        </div>
      </div>
    </WithAssistant>
  );
}

function Continuous(screen: ScreenProps) {
  return (
    <WithAssistant screen={screen}>
      <Surroundings />
      <ConcursoTable screen={screen} selected={[screen.chosen]} />
      <div className="mt-10 grid grid-cols-1 gap-10">
        {screen.concursos.map((concurso, index) => (
          <div key={concurso.titulo} className="min-w-0">
            <Concurso
              screen={screen}
              index={index}
              anchor={index === screen.chosen ? concursoAnchor : `concurso-${index}`}
            />
            <p className="m-0 mt-3">
              <a href={`#${entryAnchor(index)}`} className="text-sm">
                ↑ Voltar à tabela
              </a>
            </p>
          </div>
        ))}
      </div>
    </WithAssistant>
  );
}

const screens = {
  S1: {
    name: "Ecrãs separados",
    mark: "liked",
    Screen: Separate,
    target: concursoAnchor,
    limit: 0.3,
    chat: true,
  },
  S2: {
    name: "Lado a lado",
    mark: "rest",
    Screen: SideBySide,
    target: concursoAnchor,
    limit: 0.6,
    chat: false,
  },
  S3: {
    name: "Abrir na linha",
    mark: "rest",
    Screen: InRow,
    target: undefined,
    limit: 0.3,
    chat: true,
  },
  S4: {
    name: "Painel sobre a tabela",
    mark: "rest",
    Screen: Drawer,
    target: undefined,
    limit: 0.9,
    chat: true,
  },
  S5: {
    name: "Comparar dois",
    mark: "rest",
    Screen: Compare,
    target: concursoAnchor,
    limit: 0.85,
    chat: false,
  },
  S6: {
    name: "Tudo seguido",
    mark: "rest",
    Screen: Continuous,
    target: concursoAnchor,
    limit: 0,
    chat: true,
  },
} as const;

type Option = { readonly name: string; readonly mark: "new" | "liked" | "rest" };

const optionGroups = [
  { mark: "new", label: "Novas" },
  { mark: "liked", label: "★ Gostou" },
  { mark: "rest", label: "Restantes" },
] as const;

function Choice<Key extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Readonly<Record<Key, Option>>;
  value: Key;
  onChange: (key: Key) => void;
}) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-x-2 sm:flex-row sm:items-center">
      <span className="text-caption opacity-75">{label}</span>
      <select
        aria-label={label}
        className="h-7 w-full min-w-0 cursor-pointer rounded border-0 bg-panel px-1.5 font-sans text-xs font-semibold text-fg"
        value={value}
        onChange={(event) => {
          const next = keysOf(options).find((key) => key === event.target.value);

          if (next) onChange(next);
        }}
      >
        {optionGroups.map((group) => {
          const keys = keysOf(options).filter((key) => options[key].mark === group.mark);

          return keys.length > 0 ? (
            <optgroup key={group.mark} label={group.label}>
              {keys.map((key) => (
                <option key={key} value={key}>
                  {key} · {options[key].name}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
    </span>
  );
}

function keysOf<Key extends string>(options: Readonly<Record<Key, Option>>) {
  // SAFETY: every options record is a literal declared in this prototype, so its own keys are its type's keys.
  return Object.keys(options) as Key[];
}

const datasets = [
  { key: undefined, name: "Demo data" },
  { key: "worst", name: "Worst case" },
] as const;

export function MixPrototypePage() {
  const search = route.useSearch();

  const { screen = "S1", table = "T1", concurso: view = "C1", data, n, m, open = false } = search;

  const navigate = route.useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const concursos = mixDatasets[data ?? "demo"];
  const chosen = n === undefined || n < concursos.length ? n : 0;
  const other = m !== undefined && m < concursos.length && m !== chosen ? m : undefined;
  const { Screen, target, limit } = screens[screen];
  const chat = search.chat ?? screens[screen].chat;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const change = (next: Partial<typeof search>, replace: boolean) =>
    navigate({
      search: { ...search, screen, table, concurso: view, n: chosen, m: other, open, ...next },
      replace,
      resetScroll: false,
    });

  async function openConcurso(index: number) {
    if (screen === "S3" && open && index === chosen) return closeConcurso();

    const previous = chosen ?? 0;

    await change({ n: index, m: index === previous ? other : previous, open: true }, false);
    reveal(target ?? entryAnchor(index), limit);
  }

  async function closeConcurso() {
    await change({ open: false }, false);

    if (chosen !== undefined) reveal(entryAnchor(chosen), 0.8);
  }

  const revealOnLoad = useEffectEvent(() => {
    if (open && chosen !== undefined) reveal(target ?? entryAnchor(chosen), limit);
  });

  useEffect(() => revealOnLoad(), []);

  async function changeChat(next: boolean) {
    await change({ chat: next }, true);
    requestAnimationFrame(() =>
      document.getElementById(next ? hideChatButton : showChatButton)?.focus(),
    );
  }

  function changeScreen(next: ScreenKey) {
    void change({ screen: next }, true);
  }

  function changeTable(next: TableKey) {
    void change({ table: next, open: screen === "S1" ? false : open }, true);
  }

  function changeView(next: ConcursoKey) {
    void change({ concurso: next, n: chosen ?? 0, open: true }, true);
  }

  return (
    <>
      <Screen
        concursos={concursos}
        table={table}
        view={view}
        chosen={chosen}
        other={other}
        open={open}
        onOpen={(index) => void openConcurso(index)}
        onClose={() => void closeConcurso()}
        chat={chat}
        onHideChat={() => void changeChat(false)}
        expanded={expanded}
        onExpand={setExpanded}
      />
      <div aria-hidden="true" className={chat ? "h-16 sm:h-6" : "h-28 sm:h-16"} />
      {chat ? null : (
        <button
          id={showChatButton}
          aria-label="Mostrar assistente"
          title="Mostrar assistente"
          className="fixed right-4 bottom-28 z-[15] m-0 flex h-11 w-11 items-center justify-center rounded-full text-sm font-semibold shadow-lg sm:bottom-14"
          onClick={() => void changeChat(true)}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none">
            <rect
              x="3"
              y="4"
              width="14"
              height="12"
              rx="1.5"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="m9 8 3 2-3 2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
      {collapsed ? (
        <button
          className="fixed right-2 bottom-2 z-30 m-0 rounded-full bg-fg px-3 py-1.5 text-xs font-semibold text-panel"
          aria-expanded={false}
          onClick={() => setCollapsed(false)}
        >
          {screen} · {table} · {view}
        </button>
      ) : (
        <div
          role="group"
          aria-label="Escolher variações"
          className="fixed inset-x-0 bottom-0 z-30 flex flex-wrap items-center gap-x-4 gap-y-1.5 bg-fg px-3 py-2 text-panel sm:flex-nowrap"
        >
          <div className="flex min-w-0 flex-1 basis-full gap-x-3 sm:basis-auto">
            <Choice label="Ecrã" options={screens} value={screen} onChange={changeScreen} />
            <Choice label="Tabela" options={tables} value={table} onChange={changeTable} />
            <Choice label="Concurso" options={concursoViews} value={view} onChange={changeView} />
          </div>
          <div role="group" aria-label="Data" className="flex gap-1 text-xs whitespace-nowrap">
            {datasets.map((dataset) => (
              <button
                key={dataset.name}
                aria-pressed={data === dataset.key}
                className={`m-0 px-2.5 py-1 ${data === dataset.key ? "bg-panel font-semibold text-fg" : "bg-transparent text-panel"}`}
                onClick={() => void change({ data: dataset.key }, true)}
              >
                {dataset.name}
              </button>
            ))}
          </div>
          <button
            className="m-0 ml-auto bg-transparent px-2 py-1 text-xs text-panel underline"
            aria-expanded
            onClick={() => setCollapsed(true)}
          >
            Esconder
          </button>
        </div>
      )}
    </>
  );
}
