import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";
import { LoteLabel } from "./readingPrototypeChips.js";
import {
  Changes,
  Facts,
  LotesComparison,
  Timeline,
  comparedFieldsOf,
  sharedFactsOf,
} from "./readingPrototypeCompared.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import {
  alterationsOf,
  deadlineOf,
  durationOf,
  factOf,
  shortDate,
  stated,
} from "./readingPrototypeShapes.js";
import { SheetHeading, Title, noticeFactsOf, notStated } from "./readingPrototypeUnits.js";
import type { UnitProps } from "./readingPrototypeUnits.js";

const route = getRouteApi("/prototype/mix");

function SharedSection({ concurso, heading }: UnitProps & { readonly heading?: string }) {
  const several = concurso.lotes.length > 1;
  const shared = sharedFactsOf(concurso);

  return (
    <>
      <SheetHeading>{heading ?? (several ? "Igual em todos os lotes" : "A obra")}</SheetHeading>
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

function KpiStrip({ concurso }: UnitProps) {
  const deadline = deadlineOf(concurso);

  const items = [
    { label: "Valor total", value: stated(concurso.valor) ?? notStated, strong: true },
    {
      label: "Entrega",
      value: deadline ? shortDate(deadline) : notStated,
      note: deadline?.time,
    },
    { label: "Execução", value: durationOf(concurso) ?? notStated },
    {
      label: "Lotes",
      value: concurso.lotes.length === 1 ? "1 lote" : `${concurso.lotes.length} lotes`,
      note: stated(concurso.concelho) ?? "Vários locais",
    },
  ];

  return (
    <dl className="m-0 mt-5 grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-panel2 text-sm @2xl:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="border-r border-b border-line px-3.5 py-2.5 last:border-r-0 @2xl:border-b-0"
        >
          <dt className="text-xs text-muted">{item.label}</dt>
          <dd
            className={`m-0 mt-0.5 tabular-nums ${item.strong ? "text-base font-semibold text-fg" : "font-semibold"}`}
          >
            {item.value}
          </dd>
          {item.note ? <dd className="m-0 text-xs text-muted">{item.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

export function KpiHeaderConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;

  return (
    <>
      <Title concurso={concurso} />
      <KpiStrip concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <SummaryColumns concurso={concurso} />
      {several ? <LotesComparison concurso={concurso} /> : null}
    </>
  );
}

export function SidebarTimelineConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;

  return (
    <>
      <Title concurso={concurso} />
      <div className="mt-4 grid grid-cols-1 gap-y-6 @min-[52rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="@container min-w-0 @min-[52rem]:pr-6">
          <SheetHeading>O concurso</SheetHeading>
          <Facts facts={noticeFactsOf(concurso)} />
          <SharedSection concurso={concurso} />
        </div>
        <div className="@container min-w-0 @min-[52rem]:border-l-2 @min-[52rem]:border-line @min-[52rem]:pl-6">
          <SheetHeading>Cronologia</SheetHeading>
          <Timeline concurso={concurso} />
          <Changes concurso={concurso} />
        </div>
      </div>
      {several ? <LotesComparison concurso={concurso} /> : null}
    </>
  );
}

export function LotesFirstConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;

  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      {several ? <LotesComparison concurso={concurso} /> : null}
      <SummaryColumns concurso={concurso} />
    </>
  );
}

type TabKey = "resumo" | "lotes" | "cronologia";

export function TabbedConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const changes = alterationsOf(concurso).length;
  const [active, setActive] = useState<TabKey>("resumo");

  const tabs: readonly { readonly key: TabKey; readonly label: string }[] = [
    { key: "resumo", label: "Resumo" },
    ...(several ? [{ key: "lotes" as const, label: `Lotes (${concurso.lotes.length})` }] : []),
    {
      key: "cronologia",
      label: changes > 0 ? `Cronologia e alterações (${changes})` : "Cronologia",
    },
  ];

  const current = !several && active === "lotes" ? "resumo" : active;

  return (
    <>
      <Title concurso={concurso} />
      <KpiStrip concurso={concurso} />
      <div
        role="tablist"
        aria-label="Secções do concurso"
        className="mt-6 flex flex-wrap gap-1 border-b border-line"
      >
        {tabs.map((tab) => {
          const selected = current === tab.key;

          return (
            <button
              key={tab.key}
              role="tab"
              aria-selected={selected}
              className={`m-0 -mb-px rounded-none border-b-2 bg-transparent px-3.5 py-2 text-sm font-semibold ${
                selected
                  ? "border-accent text-accent"
                  : "border-transparent text-muted hover:text-fg"
              }`}
              onClick={() => setActive(tab.key)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" className="pt-2">
        {current === "resumo" ? <SummaryColumns concurso={concurso} /> : null}
        {current === "lotes" && several ? <LotesComparison concurso={concurso} /> : null}
        {current === "cronologia" ? (
          <>
            <Timeline concurso={concurso} byStepCount />
            <Changes concurso={concurso} />
          </>
        ) : null}
      </div>
    </>
  );
}

function TransposedLotesTable({
  concurso,
  unbroken = false,
  heading,
}: UnitProps & { readonly unbroken?: boolean; readonly heading?: string }) {
  const { all = false } = route.useSearch();
  const navigate = route.useNavigate();
  const { lotes } = concurso;
  const fields = comparedFieldsOf(concurso);
  const distinct = fields.some((field) => field.varies);
  const shown = all ? fields : fields.filter((field) => field.varies);
  const cell = "border-r border-b border-line px-3 py-2.5 align-top last:border-r-0";

  return (
    <>
      <SheetHeading>
        <span className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          {heading ??
            (distinct ? `O que muda nos ${lotes.length} lotes` : `${lotes.length} lotes iguais`)}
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
        <div role="region" aria-label="Tabela de lotes por linha" className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="w-24 border-r border-b border-line bg-panel2 px-3 py-2 text-left text-xs font-semibold text-muted"
                >
                  Lote
                </th>
                {shown.map((field) => (
                  <th
                    key={field.label}
                    scope="col"
                    className={`border-r border-b border-line bg-panel2 px-3 py-2 text-xs font-semibold text-muted last:border-r-0 ${
                      field.label === "Valor" || field.label === "Execução"
                        ? "text-right"
                        : "text-left"
                    } ${unbroken && field.label === "Distância" ? "whitespace-nowrap" : ""}`}
                  >
                    {field.label}
                    {field.varies ? null : <span className="block font-normal">igual</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lotes.map((lote) => (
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
                        field.label === "Valor" || field.label === "Execução"
                          ? "text-right whitespace-nowrap"
                          : ""
                      } ${unbroken && field.label === "Distância" ? "whitespace-nowrap" : ""} ${unbroken && (field.label === "Categoria" || field.label === "Local") ? "@min-[52rem]:min-w-36" : ""} ${cell}`}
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

export function LotesAsRowsConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;

  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <SummaryColumns concurso={concurso} />
      {several ? <TransposedLotesTable concurso={concurso} /> : null}
    </>
  );
}

export function SingleColumnConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;

  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <SheetHeading>O concurso</SheetHeading>
      <Facts facts={noticeFactsOf(concurso)} />
      <Changes concurso={concurso} />
      <SharedSection concurso={concurso} />
      {several ? <TransposedLotesTable concurso={concurso} unbroken /> : null}
    </>
  );
}

export function ConcursoAndLotes({ concurso }: UnitProps) {
  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <SheetHeading>O concurso</SheetHeading>
      <Facts facts={noticeFactsOf(concurso)} />
      {concurso.lotes.length > 1 ? (
        <TransposedLotesTable concurso={concurso} heading="Os lotes" unbroken />
      ) : (
        <SharedSection concurso={concurso} />
      )}
    </>
  );
}

export function ShortHeadingsConcurso({ concurso }: UnitProps) {
  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <SheetHeading>Concurso</SheetHeading>
      <Facts facts={noticeFactsOf(concurso)} />
      {concurso.lotes.length > 1 ? (
        <TransposedLotesTable concurso={concurso} heading="Lotes" unbroken />
      ) : (
        <SharedSection concurso={concurso} heading="Obra" />
      )}
    </>
  );
}

function CollapsibleSection({
  title,
  hint,
  defaultOpen = true,
  children,
}: {
  readonly title: string;
  readonly hint?: string;
  readonly defaultOpen?: boolean;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="mt-5 border-t-2 border-fg pt-2">
      <button
        type="button"
        aria-expanded={open}
        className="m-0 flex w-full items-baseline justify-between gap-4 bg-transparent p-0 text-left text-sm font-semibold text-fg hover:text-accent"
        onClick={() => setOpen((previous) => !previous)}
      >
        <span className="flex items-baseline gap-2">
          <span aria-hidden="true" className="w-3 text-muted">
            {open ? "▾" : "▸"}
          </span>
          <span>{title}</span>
          {!open && hint ? <span className="text-xs font-normal text-muted">· {hint}</span> : null}
        </span>
        <span className="text-xs font-normal text-muted">{open ? "Recolher" : "Expandir"}</span>
      </button>
      {open ? <div className="pt-2">{children}</div> : null}
    </section>
  );
}

function concursoHint(concurso: PrototypeConcurso) {
  return [factOf(concurso, "Plataforma"), factOf(concurso, "Estado")].filter(Boolean).join(" · ");
}

export function CollapsibleSectionsConcurso({ concurso }: UnitProps) {
  const several = concurso.lotes.length > 1;
  const shared = sharedFactsOf(concurso);
  const changes = alterationsOf(concurso).length;

  return (
    <>
      <Title concurso={concurso} />
      <Timeline concurso={concurso} byStepCount />
      <CollapsibleSection title="O concurso" hint={concursoHint(concurso)} defaultOpen>
        <Facts facts={noticeFactsOf(concurso)} />
        {changes > 0 ? <Changes concurso={concurso} /> : null}
      </CollapsibleSection>
      <CollapsibleSection
        title={several ? "Igual em todos os lotes" : "A obra"}
        hint={shared.length > 0 ? `${shared.length} campos` : "Tudo varia"}
        defaultOpen={!several}
      >
        {shared.length > 0 ? (
          <Facts facts={shared} />
        ) : (
          <p className="m-0 max-w-none border-b border-line py-2.5 text-sm text-muted">
            Todos os campos variam entre os lotes.
          </p>
        )}
      </CollapsibleSection>
      {several ? (
        <CollapsibleSection title={`Lotes (${concurso.lotes.length})`} defaultOpen>
          <TransposedLotesTable concurso={concurso} />
        </CollapsibleSection>
      ) : null}
    </>
  );
}
