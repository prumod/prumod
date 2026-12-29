import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { LoteLabel } from "./readingPrototypeChips.js";
import {
  Changes,
  Facts,
  Timeline,
  comparedFieldsOf,
  sharedFactsOf,
} from "./readingPrototypeCompared.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import {
  alterationsOf,
  amountOf,
  descriptionOf,
  placeOf,
  stated,
  warningsOf,
} from "./readingPrototypeShapes.js";
import type { Lote } from "./readingPrototypeShapes.js";
import { SheetHeading, Title, noticeFactsOf, notStated } from "./readingPrototypeUnits.js";
import type { UnitProps } from "./readingPrototypeUnits.js";

const route = getRouteApi("/prototype/mix");

type SortDirection = "asc" | "desc";

type SortState = { readonly key: string; readonly direction: SortDirection };

function numericValueOf(label: string, lote: Lote) {
  if (label === "Valor") return amountOf(lote.valor);

  if (label === "Execução") {
    const match = /\d+/.exec(stated(lote.prazo) ?? "");

    return match ? Number(match[0]) : undefined;
  }

  return undefined;
}

function isNumericColumn(label: string) {
  return label === "Valor" || label === "Execução";
}

function nextSort(current: SortState | undefined, key: string): SortState | undefined {
  if (!current || current.key !== key) return { key, direction: "asc" };

  if (current.direction === "asc") return { key, direction: "desc" };

  return undefined;
}

function sortArrow(sort: SortState | undefined, key: string) {
  if (!sort || sort.key !== key) return "↕";

  return sort.direction === "asc" ? "↑" : "↓";
}

function ariaSortOf(sort: SortState | undefined, key: string) {
  if (!sort || sort.key !== key) return undefined;

  return sort.direction === "asc" ? ("ascending" as const) : ("descending" as const);
}

function SharedSection({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const shared = sharedFactsOf(concurso);

  return (
    <>
      <SheetHeading>{several ? "Igual em todos os lotes" : "A obra"}</SheetHeading>
      {shared.length > 0 ? (
        <Facts facts={shared} />
      ) : (
        <p className="m-0 max-w-none border-b border-line py-2.5 text-sm text-muted">
          Todos os campos variam entre os lotes.
        </p>
      )}
    </>
  );
}

function SummaryColumns({ concurso }: UnitProps) {
  return (
    <div className="grid grid-cols-1 @min-[52rem]:grid-cols-2">
      <div className="@container min-w-0 @min-[52rem]:pr-6">
        <SheetHeading>O concurso</SheetHeading>
        <Facts facts={noticeFactsOf(concurso)} />
        <Changes concurso={concurso} />
      </div>
      <div className="@container min-w-0 @min-[52rem]:border-l-2 @min-[52rem]:border-line @min-[52rem]:pl-6">
        <SharedSection concurso={concurso} />
      </div>
    </div>
  );
}

function AlterationsAlert({ concurso }: UnitProps) {
  const count = alterationsOf(concurso).length;

  if (count === 0) return null;

  return (
    <div
      role="status"
      className="mt-4 flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-fg"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
      >
        <path d="M8 2 1.5 13.5h13L8 2Z" strokeLinejoin="round" />
        <path d="M8 6.5v3.5M8 11.75h.01" strokeLinecap="round" />
      </svg>
      <p className="m-0 max-w-none">
        {count === 1
          ? "Este concurso tem 1 alteração registada após a publicação."
          : `Este concurso tem ${count} alterações registadas após a publicação.`}{" "}
        Consulta a secção de alterações para confirmar prazos e valores atualizados.
      </p>
    </div>
  );
}

function SortableLotesTable({ concurso }: UnitProps) {
  const { all = false } = route.useSearch();
  const navigate = route.useNavigate();
  const [sort, setSort] = useState<SortState | undefined>(undefined);
  const { lotes } = concurso;
  const fields = comparedFieldsOf(concurso);
  const distinct = fields.some((field) => field.varies);
  const shown = all ? fields : fields.filter((field) => field.varies);
  const cell = "border-r border-b border-line px-3 py-2.5 align-top last:border-r-0";

  const sortedLotes = sort
    ? lotes.toSorted((left, right) => {
        const factor = sort.direction === "asc" ? 1 : -1;

        if (sort.key === "Lote") return (Number(left.numero) - Number(right.numero)) * factor;

        const field = shown.find((item) => item.label === sort.key);

        if (!field) return 0;

        if (isNumericColumn(field.label)) {
          const leftNum = numericValueOf(field.label, left);
          const rightNum = numericValueOf(field.label, right);

          if (leftNum === undefined && rightNum === undefined) return 0;

          if (leftNum === undefined) return 1;

          if (rightNum === undefined) return -1;

          return (leftNum - rightNum) * factor;
        }

        const leftText = String(field.read(left) ?? "");
        const rightText = String(field.read(right) ?? "");

        return leftText.localeCompare(rightText, "pt-PT") * factor;
      })
    : lotes;

  return (
    <>
      <SheetHeading>
        <span className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          {distinct ? `O que muda nos ${lotes.length} lotes` : `${lotes.length} lotes iguais`}
          <label className="m-0 flex cursor-pointer items-center gap-2 text-sm font-normal">
            <input
              type="checkbox"
              role="switch"
              className="m-0 h-4 w-4 accent-accent"
              checked={all}
              onChange={(event) =>
                void navigate({
                  search: (previous) => ({ ...previous, all: event.target.checked || undefined }),
                  replace: true,
                  resetScroll: false,
                })
              }
            />
            Mostrar tudo
          </label>
        </span>
      </SheetHeading>
      {distinct ? null : (
        <p className="m-0 max-w-none border-b border-line py-2.5 text-sm">
          Os dados do anúncio não distinguem os lotes.
        </p>
      )}
      {shown.length > 0 ? (
        <div
          role="region"
          aria-label="Tabela de lotes ordenável"
          className="max-h-[34rem] overflow-auto rounded-md border border-line"
        >
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-10">
              <tr>
                <th
                  scope="col"
                  aria-sort={ariaSortOf(sort, "Lote")}
                  className="w-24 border-r border-b border-line bg-panel2 px-3 py-2 text-left text-xs font-semibold text-muted"
                >
                  <button
                    type="button"
                    className="m-0 inline-flex items-center gap-1 bg-transparent p-0 text-xs font-semibold text-muted hover:text-fg"
                    onClick={() => setSort((previous) => nextSort(previous, "Lote"))}
                  >
                    Lote
                    <span aria-hidden="true">{sortArrow(sort, "Lote")}</span>
                  </button>
                </th>
                {shown.map((field) => {
                  const numeric = isNumericColumn(field.label);

                  return (
                    <th
                      key={field.label}
                      scope="col"
                      aria-sort={ariaSortOf(sort, field.label)}
                      className={`border-r border-b border-line bg-panel2 px-3 py-2 text-xs font-semibold text-muted last:border-r-0 ${
                        numeric ? "text-right" : "text-left"
                      }`}
                    >
                      <button
                        type="button"
                        className={`m-0 inline-flex items-center gap-1 bg-transparent p-0 text-xs font-semibold text-muted hover:text-fg ${
                          numeric ? "flex-row-reverse" : ""
                        }`}
                        onClick={() => setSort((previous) => nextSort(previous, field.label))}
                      >
                        <span>
                          {field.label}
                          {field.varies ? null : <span className="block font-normal">igual</span>}
                        </span>
                        <span aria-hidden="true">{sortArrow(sort, field.label)}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedLotes.map((lote) => (
                <tr key={lote.numero}>
                  <th scope="row" className={`bg-panel font-normal ${cell}`}>
                    <LoteLabel numbers={[lote.numero]} />
                  </th>
                  {shown.map((field) => (
                    <td
                      key={field.label}
                      className={`tabular-nums ${
                        field.label === "Obra" ? "min-w-52 font-semibold" : ""
                      } ${
                        isNumericColumn(field.label) ? "text-right whitespace-nowrap" : ""
                      } ${cell}`}
                    >
                      {field.read(lote) ?? (
                        <span className="font-normal text-muted">{field.absent}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

type SectionTab = {
  readonly key: string;
  readonly label: string;
  readonly content: ReactNode;
};

function ResponsiveTabs({
  tabs,
  defaultKey,
  label,
}: {
  readonly tabs: readonly SectionTab[];
  readonly defaultKey: string;
  readonly label: string;
}) {
  const baseId = useId();
  const [activeKey, setActiveKey] = useState(defaultKey);
  const [openKeys, setOpenKeys] = useState<readonly string[]>([defaultKey]);
  const currentKey = tabs.some((tab) => tab.key === activeKey) ? activeKey : tabs[0].key;
  const activeTab = tabs.find((tab) => tab.key === currentKey) ?? tabs[0];

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const keyMap = new Map<string, number>([
      ["ArrowRight", (index + 1) % tabs.length],
      ["ArrowLeft", (index - 1 + tabs.length) % tabs.length],
      ["Home", 0],
      ["End", tabs.length - 1],
    ]);

    const nextIndex = keyMap.get(event.key);

    if (nextIndex === undefined) return;

    event.preventDefault();
    const nextTab = tabs[nextIndex];

    setActiveKey(nextTab.key);
    document.getElementById(`${baseId}-tab-${nextTab.key}`)?.focus();
  }

  function toggleMobile(key: string) {
    setOpenKeys((previous) =>
      previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key],
    );
  }

  return (
    <div className="mt-5">
      <div className="hidden @min-[40rem]:block">
        <div
          role="tablist"
          aria-label={label}
          className="flex flex-wrap gap-1 border-b border-line"
        >
          {tabs.map((tab, index) => {
            const selected = tab.key === currentKey;

            return (
              <button
                key={tab.key}
                id={`${baseId}-tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${tab.key}`}
                tabIndex={selected ? 0 : -1}
                className={`m-0 -mb-px rounded-none border-b-2 bg-transparent px-3.5 py-2 text-sm font-semibold ${
                  selected
                    ? "border-accent text-accent"
                    : "border-transparent text-muted hover:text-fg"
                }`}
                onClick={() => setActiveKey(tab.key)}
                onKeyDown={(event) => handleKeyDown(event, index)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <div
          id={`${baseId}-panel-${activeTab.key}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab.key}`}
          className="pt-2"
        >
          {activeTab.content}
        </div>
      </div>

      <div className="block @min-[40rem]:hidden">
        {tabs.map((tab) => {
          const isOpen = openKeys.includes(tab.key);

          return (
            <section key={tab.key} className="border-t border-line py-2.5 last:border-b">
              <button
                type="button"
                aria-expanded={isOpen}
                className="m-0 flex w-full items-center justify-between bg-transparent p-0 text-left text-sm font-semibold text-fg"
                onClick={() => toggleMobile(tab.key)}
              >
                <span>{tab.label}</span>
                <span aria-hidden="true" className="text-xs font-normal text-muted">
                  {isOpen ? "Recolher" : "Expandir"}
                </span>
              </button>
              {isOpen ? <div className="pt-2">{tab.content}</div> : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function CleanTabbedConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const changes = alterationsOf(concurso).length;

  const tabs: readonly SectionTab[] = [
    {
      key: "resumo",
      label: "Resumo",
      content: <SummaryColumns concurso={concurso} />,
    },
    ...(several
      ? [
          {
            key: "lotes",
            label: `Lotes (${concurso.lotes.length})`,
            content: <SortableLotesTable concurso={concurso} />,
          },
        ]
      : []),
    {
      key: "cronologia",
      label: changes > 0 ? `Cronologia e alterações (${changes})` : "Cronologia",
      content: (
        <>
          <Timeline concurso={concurso} byStepCount />
          <Changes concurso={concurso} />
        </>
      ),
    },
  ];

  return (
    <>
      <Title concurso={concurso} />
      <ResponsiveTabs tabs={tabs} defaultKey="resumo" label="Secções do concurso" />
    </>
  );
}

export function AllFirstTabbedConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const changes = alterationsOf(concurso).length;

  const tabs: readonly SectionTab[] = [
    {
      key: "tudo",
      label: "Tudo",
      content: (
        <>
          <Timeline concurso={concurso} byStepCount />
          <SummaryColumns concurso={concurso} />
          {several ? <SortableLotesTable concurso={concurso} /> : null}
        </>
      ),
    },
    {
      key: "resumo",
      label: "Resumo",
      content: <SummaryColumns concurso={concurso} />,
    },
    ...(several
      ? [
          {
            key: "lotes",
            label: `Lotes (${concurso.lotes.length})`,
            content: <SortableLotesTable concurso={concurso} />,
          },
        ]
      : []),
    {
      key: "cronologia",
      label: changes > 0 ? `Cronologia (${changes})` : "Cronologia",
      content: (
        <>
          <Timeline concurso={concurso} byStepCount />
          <Changes concurso={concurso} />
        </>
      ),
    },
  ];

  return (
    <>
      <Title concurso={concurso} />
      <ResponsiveTabs tabs={tabs} defaultKey="tudo" label="Secções do concurso" />
    </>
  );
}

export function AnchorNavConcurso({ concurso }: UnitProps) {
  const baseId = useId();
  const several = concurso.lotes.length > 1;
  const changes = alterationsOf(concurso).length;

  const sections = [
    { key: "concurso", label: "O concurso" },
    { key: "obra", label: several ? "Igual em todos" : "A obra" },
    { key: "cronologia", label: "Cronologia" },
    ...(changes > 0 ? [{ key: "alteracoes", label: `Alterações (${changes})` }] : []),
    ...(several ? [{ key: "lotes", label: `Lotes (${concurso.lotes.length})` }] : []),
  ];

  const [activeKey, setActiveKey] = useState(sections[0].key);

  function jumpTo(key: string) {
    setActiveKey(key);
    document.getElementById(`${baseId}-${key}`)?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <>
      <Title concurso={concurso} />
      <div className="mt-5 grid grid-cols-1 gap-6 @min-[56rem]:grid-cols-[12rem_minmax(0,1fr)]">
        <nav
          aria-label="Secções do concurso"
          className="flex flex-wrap gap-1 border-b border-line pb-3 @min-[56rem]:sticky @min-[56rem]:top-4 @min-[56rem]:flex-col @min-[56rem]:self-start @min-[56rem]:border-b-0 @min-[56rem]:border-r @min-[56rem]:pb-0 @min-[56rem]:pr-3"
        >
          {sections.map((section) => {
            const active = activeKey === section.key;

            return (
              <button
                key={section.key}
                type="button"
                aria-current={active ? "location" : undefined}
                className={`m-0 rounded-md border-l-2 px-2.5 py-1.5 text-left text-sm ${
                  active
                    ? "border-accent bg-panel2 font-semibold text-accent"
                    : "border-transparent bg-transparent text-muted hover:text-fg"
                }`}
                onClick={() => jumpTo(section.key)}
              >
                {section.label}
              </button>
            );
          })}
        </nav>

        <div className="@container min-w-0 space-y-6">
          <section id={`${baseId}-concurso`}>
            <SheetHeading>O concurso</SheetHeading>
            <Facts facts={noticeFactsOf(concurso)} />
          </section>

          <section id={`${baseId}-obra`}>
            <SharedSection concurso={concurso} />
          </section>

          <section id={`${baseId}-cronologia`}>
            <SheetHeading>Cronologia</SheetHeading>
            <Timeline concurso={concurso} byStepCount />
          </section>

          {changes > 0 ? (
            <section id={`${baseId}-alteracoes`}>
              <Changes concurso={concurso} />
            </section>
          ) : null}

          {several ? (
            <section id={`${baseId}-lotes`}>
              <SortableLotesTable concurso={concurso} />
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}

function loteSearchText(concurso: PrototypeConcurso, lote: Lote) {
  return [
    lote.numero,
    descriptionOf(concurso.titulo, lote.obra),
    placeOf(lote),
    stated(lote.valor),
    stated(lote.prazo),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("pt-PT");
}

function SearchableLoteCards({ concurso }: UnitProps) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);

    return () => window.clearTimeout(timer);
  }, [query]);

  const normalized = debouncedQuery.toLocaleLowerCase("pt-PT");

  const filtered = normalized
    ? concurso.lotes.filter((lote) => loteSearchText(concurso, lote).includes(normalized))
    : concurso.lotes;

  return (
    <>
      <SheetHeading>
        <span className="flex flex-wrap items-center justify-between gap-3">
          <span>
            Lotes ({filtered.length} de {concurso.lotes.length})
          </span>
          <div role="search" className="relative flex items-center">
            <label htmlFor={inputId} className="sr-only">
              Filtrar lotes
            </label>
            <input
              id={inputId}
              type="search"
              value={query}
              placeholder="Filtrar lotes…"
              className="m-0 w-56 rounded-md border border-line bg-panel px-2.5 py-1 text-sm font-normal text-fg placeholder:text-muted focus:border-accent focus:outline-none"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </span>
      </SheetHeading>

      {filtered.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-3 @min-[42rem]:grid-cols-2 @min-[68rem]:grid-cols-3">
          {filtered.map((lote) => {
            const title = descriptionOf(concurso.titulo, lote.obra) ?? `Lote ${lote.numero}`;
            const place = placeOf(lote);
            const duration = stated(lote.prazo);
            const warnings = warningsOf(lote);

            return (
              <article
                key={lote.numero}
                className="flex flex-col justify-between rounded-md border border-line bg-panel p-3.5 text-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <LoteLabel numbers={[lote.numero]} />
                    <span className="font-semibold whitespace-nowrap tabular-nums text-fg">
                      {stated(lote.valor) ?? notStated}
                    </span>
                  </div>
                  <h4 className="m-0 mt-2 text-sm font-semibold text-fg">{title}</h4>
                  <p className="m-0 mt-1 text-xs text-muted">
                    {[place ?? notStated, duration].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {warnings.length > 0 ? (
                  <p className="m-0 mt-2.5 border-t border-line pt-2 text-xs text-amber-700 dark:text-amber-400">
                    {warnings.join(" · ")}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 rounded-md border border-line bg-panel2 px-4 py-8 text-center text-sm">
          <p className="m-0 font-semibold text-fg">Nenhum lote corresponde à pesquisa.</p>
          <p className="m-0 mt-1 text-muted">Tenta outro número, localidade ou palavra da obra.</p>
          <button
            type="button"
            className="m-0 mt-3 rounded-md border border-line bg-panel px-3 py-1.5 text-sm font-semibold text-fg hover:border-accent hover:text-accent"
            onClick={() => {
              setQuery("");
              setDebouncedQuery("");
            }}
          >
            Limpar pesquisa
          </button>
        </div>
      )}
    </>
  );
}

export function CardSearchConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;

  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <SummaryColumns concurso={concurso} />
      {several ? <SearchableLoteCards concurso={concurso} /> : null}
    </>
  );
}

export function SortableTableAlertConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;

  return (
    <>
      <Title concurso={concurso} />
      <AlterationsAlert concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <SummaryColumns concurso={concurso} />
      {several ? <SortableLotesTable concurso={concurso} /> : null}
    </>
  );
}
