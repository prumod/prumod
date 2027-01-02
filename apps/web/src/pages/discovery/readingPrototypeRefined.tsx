import { getRouteApi } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import type { ReactNode } from "react";
import { LoteLabel } from "./readingPrototypeChips.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { DetailRow, entryAnchor } from "./readingPrototypeLists.js";
import type { Entry, TableProps } from "./readingPrototypeLists.js";
import {
  alterationsOf,
  deadlineOf,
  durationOf,
  factOf,
  loteGroupsOf,
  momentOf,
  placeOf,
  shortDate,
  stated,
} from "./readingPrototypeShapes.js";
import type { Lote, LoteGroup } from "./readingPrototypeShapes.js";
import { rowTone } from "./readingPrototypeSheets.js";
import { TopScrolled } from "./readingPrototypeTopScroll.js";

const route = getRouteApi("/prototype/mix");

const referenceDay = Date.UTC(2026, 9, 1);

const nothingExpanded: ReadonlySet<string> = new Set();

export const head =
  "sticky top-0 z-10 border-r border-line bg-panel2 px-3 py-2 text-xs font-semibold text-muted last:rounded-tr-lg last:border-r-0";

export const cell =
  "px-3 align-top @2xl:border-r @2xl:border-line @2xl:last:border-r-0 @max-2xl:border-0 @max-2xl:p-0";

export const row = "@max-2xl:grid @max-2xl:gap-x-3 @max-2xl:gap-y-2 @max-2xl:px-4 @max-2xl:py-3";

export const plainGrid = "@max-2xl:grid-cols-2";

const gutterGrid = "@max-2xl:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1fr)]";

const smallButton = "m-0 border px-2 py-1 text-xs font-semibold text-fg hover:border-accent";

export type StateKind = "altered" | "expired" | "warned";

export type ConcursoState = {
  readonly kind: StateKind;
  readonly label: string;
  readonly explanation: string;
};

type Column = {
  readonly name: string;
  readonly width: string;
  readonly numeric: boolean;
  readonly className: string;
  readonly clamp?: string;
  readonly mark?: StateKind;
  readonly read: (concurso: PrototypeConcurso) => string | undefined;
  readonly note?: (concurso: PrototypeConcurso) => string | undefined;
  readonly readLote?: (lote: Lote) => string | undefined;
  readonly absent: string;
};

type Sheet = { readonly scroller: string; readonly table: string; readonly toggle: string };

type Layout = {
  readonly columns: readonly Column[];
  readonly marks: "contextual" | "gutter" | "explained";
  readonly entityBelowTitle: boolean;
  readonly sheet?: Sheet;
  readonly topScroll?: boolean;
  readonly pageWidth?: string;
};

type Explain = {
  readonly current: StateKind | undefined;
  readonly panelId: string;
  readonly toggle: (kind: StateKind) => void;
};

export const icons = {
  altered: {
    path: "M11.5 2.5a1.8 1.8 0 0 1 2.5 2.5L6 13l-3.5 1 1-3.5 8-8Z",
    tone: "text-amber",
    slot: "@2xl:col-start-1",
  },
  expired: {
    path: "M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0ZM8 4.5V8l2.3 1.5",
    tone: "text-danger",
    slot: "@2xl:col-start-2",
  },
  warned: {
    path: "M8 2.2 14.5 13.5h-13ZM8 6.5v3M8 11.5v.1",
    tone: "text-amber",
    slot: "@2xl:col-start-3",
  },
} as const;

function alteredState(concurso: PrototypeConcurso): readonly ConcursoState[] {
  const alterations = alterationsOf(concurso);

  const latest = alterations
    .toSorted((a, b) => (momentOf(a.data)?.order ?? 0) - (momentOf(b.data)?.order ?? 0))
    .at(-1);

  if (!latest) return [];

  const count = alterations.length === 1 ? "1 alteração" : `${alterations.length} alterações`;
  const moment = momentOf(latest.data);
  const date = moment ? ` em ${shortDate(moment)}` : "";
  const reason = latest.motivo || "motivo não indicado";

  return [
    {
      kind: "altered",
      label: `Concurso alterado (${count})`,
      explanation: `${count}. Última${date}: ${reason}`,
    },
  ];
}

function expiredState(concurso: PrototypeConcurso, today: number): readonly ConcursoState[] {
  const deadline = deadlineOf(concurso);

  if (!deadline || deadline.order >= today) return [];

  const label = `Prazo de entrega terminado em ${shortDate(deadline)}`;

  return [{ kind: "expired", label, explanation: label }];
}

export function warningText(avisos: readonly string[]) {
  return [...new Set(avisos)].join("; ");
}

function warnedState(concurso: PrototypeConcurso): readonly ConcursoState[] {
  const avisos = concurso.lotes.flatMap((lote) => lote.avisos);
  const single = concurso.lotes.length === 1;

  if (avisos.length === 0) return [];

  const byGroup = loteGroupsOf(concurso)
    .filter((group) => group.lote.avisos.length > 0)
    .map((group) => `${group.name}: ${warningText(group.lote.avisos)}`)
    .join(". ");

  return [
    {
      kind: "warned",
      label: `${single ? "Aviso no lote" : "Avisos nos lotes"}: ${warningText(avisos)}`,
      explanation: single ? warningText(avisos) : byGroup,
    },
  ];
}

export function statesOf(concurso: PrototypeConcurso, today = referenceDay) {
  return [...alteredState(concurso), ...expiredState(concurso, today), ...warnedState(concurso)];
}

function StateIcon({ kind }: { readonly kind: StateKind }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[kind].path} />
    </svg>
  );
}

export function StateMark({
  kind,
  label,
  explain,
  className = "",
}: {
  readonly kind: StateKind;
  readonly label: string;
  readonly explain?: Explain;
  readonly className?: string;
}) {
  if (!explain)
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        data-state={kind}
        className={`inline-flex h-5 w-4 shrink-0 items-center justify-center ${icons[kind].tone} ${className}`}
      >
        <StateIcon kind={kind} />
      </span>
    );

  const open = explain.current === kind;

  return (
    <button
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={open ? explain.panelId : undefined}
      data-state={kind}
      className={`relative z-[1] -my-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center border p-0 hover:border-line ${open ? "border-line bg-panel" : "border-transparent bg-transparent"} ${icons[kind].tone} ${className}`}
      onClick={(event) => {
        event.stopPropagation();
        explain.toggle(kind);
      }}
    >
      <StateIcon kind={kind} />
    </button>
  );
}

function StateMarks({
  states,
  kind,
  explain,
}: {
  readonly states: readonly ConcursoState[];
  readonly kind: StateKind | undefined;
  readonly explain?: Explain;
}) {
  return states
    .filter((state) => state.kind === kind)
    .map((state) => (
      <StateMark key={state.kind} kind={state.kind} label={state.label} explain={explain} />
    ));
}

const entity: Column = {
  name: "Entidade",
  width: "w-48",
  numeric: false,
  className: "",
  clamp: "line-clamp-2",
  read: (concurso) => factOf(concurso, "Entidade adjudicante"),
  absent: "—",
};

const delivery: Column = {
  name: "Entrega",
  width: "w-36",
  numeric: false,
  className: "whitespace-nowrap tabular-nums",
  mark: "expired",
  read: (concurso) => {
    const deadline = deadlineOf(concurso);

    return deadline ? shortDate(deadline) : undefined;
  },
  note: (concurso) => deadlineOf(concurso)?.time,
  absent: "—",
};

export const place: Column = {
  name: "Local",
  width: "w-36",
  numeric: false,
  className: "",
  mark: "warned",
  read: (concurso) => stated(concurso.concelho),
  readLote: (lote) => stated(lote.freguesia) ?? placeOf(lote),
  absent: "Vários locais",
};

const duration: Column = {
  name: "Execução",
  width: "w-32",
  numeric: true,
  className: "whitespace-nowrap tabular-nums @2xl:text-right",
  read: durationOf,
  readLote: (lote) => stated(lote.prazo),
  absent: "—",
};

const value: Column = {
  name: "Valor",
  width: "w-32",
  numeric: true,
  className: "font-semibold whitespace-nowrap tabular-nums @2xl:text-right",
  read: (concurso) => stated(concurso.valor),
  readLote: (lote) => stated(lote.valor),
  absent: "Não indicado",
};

const platform: Column = {
  name: "Plataforma",
  width: "w-32",
  numeric: false,
  className: "",
  read: (concurso) => factOf(concurso, "Plataforma"),
  absent: "—",
};

export const fiveColumns = [delivery, place, duration, value];

const sevenColumns = [entity, delivery, place, duration, value, platform];

export function CellLabel({ name }: { readonly name: string }) {
  return <span className="block text-xs font-normal text-muted @2xl:hidden">{name}</span>;
}

export function CellValue({
  text,
  absent,
}: {
  readonly text: string | undefined;
  readonly absent: string;
}) {
  return text ?? <span className="font-normal text-muted">{absent}</span>;
}

export function LotesButton({
  count,
  open,
  lotesId,
  onToggle,
  suffix,
}: {
  readonly count: number;
  readonly open: boolean;
  readonly lotesId: string;
  readonly onToggle: () => void;
  readonly suffix?: ReactNode;
}) {
  return (
    <button
      aria-expanded={open}
      aria-controls={open ? lotesId : undefined}
      className={`inline-flex items-center gap-1.5 border-line bg-panel whitespace-nowrap ${smallButton}`}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <span aria-hidden="true" className="w-3 text-muted">
        {open ? "▾" : "▸"}
      </span>
      {count} lotes
      {suffix}
    </button>
  );
}

function LoteRow({ group, layout }: { readonly group: LoteGroup; readonly layout: Layout }) {
  const { avisos } = group.lote;
  const gutter = layout.marks === "gutter";

  const warning =
    avisos.length > 0 && layout.marks !== "explained" ? (
      <StateMark
        kind="warned"
        label={`${group.name}: ${warningText(avisos)}`}
        className={gutter ? icons.warned.slot : ""}
      />
    ) : null;

  const description =
    group.description ??
    (group.numbers.length > 1 ? "Iguais nos dados do anúncio" : "Sem descrição própria");

  const nameFrame = layout.sheet
    ? "@2xl:py-2.5 @2xl:pr-3 @2xl:pl-4"
    : "@2xl:grid-cols-[7.5rem_minmax(0,1fr)]";

  const numbersFrame = layout.sheet
    ? ""
    : "@2xl:border-r @2xl:border-line @2xl:py-2.5 @2xl:pr-2 @2xl:pl-4";

  return (
    <tr
      className={`@max-2xl:border-b @max-2xl:border-line ${row} ${gutter ? gutterGrid : plainGrid}`}
    >
      {gutter ? (
        <td className={`@2xl:py-2.5 @max-2xl:row-span-3 ${cell}`}>
          <div className="@2xl:grid @2xl:grid-cols-3">{warning}</div>
        </td>
      ) : null}
      <th
        scope="row"
        className={`p-0 align-top font-normal @2xl:border-r @2xl:border-line @max-2xl:col-span-2 @max-2xl:border-0 ${layout.sheet ? "bg-panel2 @2xl:sticky @2xl:left-0 @2xl:z-[2]" : ""}`}
      >
        <div className={`grid gap-y-1.5 ${nameFrame}`}>
          <div className={`flex items-start gap-1 ${numbersFrame}`}>
            <LoteLabel numbers={group.numbers} />
            {gutter ? null : warning}
          </div>
          <span className={`min-w-0 wrap-anywhere ${layout.sheet ? "" : "@2xl:px-3 @2xl:py-2.5"}`}>
            {description}
          </span>
        </div>
      </th>
      {layout.columns.map((column) =>
        column.readLote ? (
          <td
            key={column.name}
            className={`@2xl:py-2.5 ${column.name === place.name ? "@max-2xl:col-span-2" : ""} ${column.className} ${cell}`}
          >
            <CellLabel name={column.name} />
            <CellValue text={column.readLote(group.lote)} absent={column.absent} />
          </td>
        ) : (
          <td key={column.name} className={`@max-2xl:hidden ${cell}`} />
        ),
      )}
    </tr>
  );
}

function ConcursoRow({
  entry,
  onOpen,
  selected,
  layout,
  open,
  onToggle,
}: {
  readonly entry: Entry;
  readonly onOpen: (index: number) => void;
  readonly selected: readonly number[];
  readonly layout: Layout;
  readonly open: boolean;
  readonly onToggle: () => void;
}) {
  const [explained, setExplained] = useState<StateKind>();
  const { concurso, index } = entry;
  const states = statesOf(concurso);
  const divided = concurso.lotes.length > 1;
  const gutter = layout.marks === "gutter";
  const besideText = gutter ? [] : states;
  const explanation = states.find((state) => state.kind === explained)?.explanation;
  const buyer = factOf(concurso, "Entidade adjudicante");
  const lotesId = `lotes-${index}`;
  const tone = selected.includes(index) ? "bg-accent-soft" : "bg-panel group-hover:bg-panel2";

  const explain =
    layout.marks === "explained"
      ? {
          current: explained,
          panelId: `explicacao-${index}`,
          toggle: (kind: StateKind) => setExplained(explained === kind ? undefined : kind),
        }
      : undefined;

  return (
    <>
      <tbody
        id={entryAnchor(index)}
        aria-current={selected.includes(index) || undefined}
        className={`group cursor-pointer @max-2xl:block @max-2xl:border-b @max-2xl:border-line ${rowTone(selected, index)}`}
        onClick={() => onOpen(index)}
      >
        <tr className={`${row} ${gutter ? gutterGrid : plainGrid}`}>
          {gutter ? (
            <td className={`@2xl:py-3 @max-2xl:row-span-3 ${cell}`}>
              <div className="flex flex-col gap-1 @2xl:grid @2xl:grid-cols-3 @2xl:gap-0">
                {states.map((state) => (
                  <StateMark
                    key={state.kind}
                    kind={state.kind}
                    label={state.label}
                    className={`@2xl:row-start-1 ${icons[state.kind].slot}`}
                  />
                ))}
              </div>
            </td>
          ) : null}
          <th
            scope="row"
            className={`align-top font-normal @2xl:border-r @2xl:border-line @2xl:py-3 @2xl:pr-3 @max-2xl:col-span-2 @max-2xl:border-0 @max-2xl:p-0 ${gutter ? "@2xl:pl-3" : "@2xl:pl-4"} ${layout.sheet ? `@2xl:sticky @2xl:left-0 @2xl:z-[2] ${tone}` : ""}`}
          >
            <div className="flex items-start gap-1.5">
              <button
                title={concurso.titulo}
                className="m-0 line-clamp-2 min-w-0 rounded-none bg-transparent p-0 text-left font-semibold text-fg wrap-anywhere hover:text-accent"
              >
                {concurso.titulo}
              </button>
              <StateMarks states={besideText} kind="altered" explain={explain} />
            </div>
            {layout.entityBelowTitle && buyer ? (
              <p className="m-0 mt-1 line-clamp-1 max-w-none text-xs text-muted">{buyer}</p>
            ) : null}
            {divided ? (
              <div className="mt-2 flex items-center gap-1.5">
                <LotesButton
                  count={concurso.lotes.length}
                  open={open}
                  lotesId={lotesId}
                  onToggle={onToggle}
                />
                <StateMarks states={besideText} kind="warned" explain={explain} />
              </div>
            ) : null}
          </th>
          {layout.columns.map((column) => {
            const note = column.note?.(concurso);
            const mark = divided && column.mark === "warned" ? undefined : column.mark;

            return (
              <td key={column.name} className={`@2xl:py-3 ${column.className} ${cell}`}>
                <CellLabel name={column.name} />
                <span className={mark ? "flex items-start gap-1" : ""}>
                  <span className={`min-w-0 ${column.clamp ?? ""}`}>
                    <CellValue text={column.read(concurso)} absent={column.absent} />
                  </span>
                  <StateMarks states={besideText} kind={mark} explain={explain} />
                </span>
                {note ? <span className="block text-xs text-muted">{note}</span> : null}
              </td>
            );
          })}
        </tr>
        {explain && explanation ? (
          <tr className="@max-2xl:block">
            <td
              colSpan={layout.columns.length + 1}
              className="px-4 py-2 @max-2xl:block @max-2xl:border-0"
            >
              <p
                id={explain.panelId}
                className="m-0 max-w-none border-l-2 border-line pl-3 text-xs text-fg wrap-anywhere"
              >
                {explanation}
              </p>
            </td>
          </tr>
        ) : null}
      </tbody>
      {open ? (
        <tbody
          id={lotesId}
          aria-label={`Lotes de ${concurso.titulo}`}
          className="cursor-pointer bg-panel2 text-xs @max-2xl:block"
          onClick={() => onOpen(index)}
        >
          {loteGroupsOf(concurso).map((group) => (
            <LoteRow key={group.name} group={group} layout={layout} />
          ))}
        </tbody>
      ) : null}
    </>
  );
}

function NarrowNameButton({
  narrow,
  className,
}: {
  readonly narrow: boolean;
  readonly className: string;
}) {
  const navigate = route.useNavigate();

  return (
    <button
      aria-pressed={narrow}
      className={`${smallButton} ${narrow ? "border-accent bg-accent-soft" : "border-line bg-panel"} ${className}`}
      onClick={() =>
        void navigate({
          search: (previous) => ({ ...previous, narrow: !narrow || undefined }),
          replace: true,
          resetScroll: false,
        })
      }
    >
      Nome estreito
    </button>
  );
}

function RefinedTable({
  entries,
  onOpen,
  selected = [],
  detail,
  expanded = nothingExpanded,
  onExpand,
  layout,
}: TableProps & { readonly layout: Layout }) {
  const { narrow = false } = route.useSearch();
  const { columns, sheet } = layout;
  const gutter = layout.marks === "gutter";

  const several = entries
    .filter(({ concurso }) => concurso.lotes.length > 1)
    .map(({ concurso }) => concurso.titulo);

  const allOpen = several.every((titulo) => expanded.has(titulo));

  const table = (
    <table
      className={`table-fixed border-separate border-spacing-0 text-sm @max-2xl:block ${sheet?.table ?? ""}`}
    >
      <thead className="@max-2xl:hidden">
        <tr>
          {gutter ? (
            <th scope="col" className={`w-18 rounded-tl-lg ${head}`}>
              <span className="sr-only">Estado</span>
            </th>
          ) : null}
          <th
            scope="col"
            className={`${gutter ? "" : "rounded-tl-lg pl-4!"} ${sheet ? "left-0 z-20!" : ""} ${head}`}
          >
            Obra
          </th>
          {columns.map((column) => (
            <th
              key={column.name}
              scope="col"
              className={`${column.width} ${column.numeric ? "text-right" : ""} ${head}`}
            >
              {column.name}
            </th>
          ))}
        </tr>
      </thead>
      {entries.map((entry) => {
        const { titulo, lotes } = entry.concurso;

        return (
          <Fragment key={entry.index}>
            <ConcursoRow
              entry={entry}
              onOpen={onOpen}
              selected={selected}
              layout={layout}
              open={lotes.length > 1 && expanded.has(titulo)}
              onToggle={() => toggle(titulo)}
            />
            {detail && entry.index === selected[0] ? (
              <tbody className="@max-2xl:block">
                <DetailRow columns={columns.length + (gutter ? 2 : 1)}>{detail}</DetailRow>
              </tbody>
            ) : null}
          </Fragment>
        );
      })}
    </table>
  );

  function toggle(titulo: string) {
    const others = [...expanded].filter((each) => each !== titulo);

    onExpand?.(new Set(expanded.has(titulo) ? others : [...others, titulo]));
  }

  return (
    <div
      data-page-scroll={layout.pageWidth ? true : undefined}
      className={`@container ${narrow ? "[--name:9rem]" : "[--name:22rem]"} ${layout.pageWidth ?? ""}`}
    >
      <div className="mb-2 flex items-center gap-3">
        {sheet ? <NarrowNameButton narrow={narrow} className={sheet.toggle} /> : null}
        {several.length > 0 ? (
          <button
            className="m-0 ml-auto bg-transparent p-0 text-sm text-accent"
            onClick={() => onExpand?.(new Set(allOpen ? [] : several))}
          >
            {allOpen ? "Fechar todos os lotes" : "Abrir todos os lotes"}
          </button>
        ) : null}
      </div>
      <div className="@container rounded-lg border border-line bg-panel">
        {sheet && layout.topScroll ? (
          <TopScrolled className={sheet.scroller}>{table}</TopScrolled>
        ) : (
          <div
            role={sheet ? "region" : undefined}
            aria-label={sheet ? "Tabela de concursos" : undefined}
            className={`rounded-lg ${sheet?.scroller ?? ""}`}
          >
            {table}
          </div>
        )}
      </div>
    </div>
  );
}

const contextualLayout: Layout = {
  columns: fiveColumns,
  marks: "contextual",
  entityBelowTitle: true,
};

const gutterLayout: Layout = { ...contextualLayout, marks: "gutter" };

const explainedLayout: Layout = { ...contextualLayout, marks: "explained" };

const steadyLayout: Layout = {
  ...contextualLayout,
  sheet: {
    scroller: "@2xl:@max-[56rem]:overflow-x-auto",
    table: "@2xl:min-w-[calc(var(--name)+34rem)]",
    toggle: "@max-2xl:hidden @min-[56rem]:hidden",
  },
};

const wideLayout: Layout = {
  columns: sevenColumns,
  marks: "contextual",
  entityBelowTitle: false,
  sheet: {
    scroller: "@2xl:@max-[76rem]:overflow-x-auto",
    table: "@2xl:min-w-[calc(var(--name)+54rem)]",
    toggle: "@max-2xl:hidden @min-[76rem]:hidden",
  },
};

export function ContextualIcons(props: TableProps) {
  return <RefinedTable {...props} layout={contextualLayout} />;
}

export function IconGutter(props: TableProps) {
  return <RefinedTable {...props} layout={gutterLayout} />;
}

export function ExplainedIcons(props: TableProps) {
  return <RefinedTable {...props} layout={explainedLayout} />;
}

export function SteadyFiveColumns(props: TableProps) {
  return <RefinedTable {...props} layout={steadyLayout} />;
}

export function SteadySevenColumns(props: TableProps) {
  return <RefinedTable {...props} layout={wideLayout} />;
}

export function TopScrollFiveColumns(props: TableProps) {
  return <RefinedTable {...props} layout={{ ...steadyLayout, topScroll: true }} />;
}

export function TopScrollSevenColumns(props: TableProps) {
  return <RefinedTable {...props} layout={{ ...wideLayout, topScroll: true }} />;
}

export function PageScrollFiveColumns(props: TableProps) {
  return (
    <RefinedTable
      {...props}
      layout={{
        ...steadyLayout,
        sheet: { scroller: "", table: "@2xl:min-w-[calc(var(--name)+34rem)]", toggle: "hidden" },
        pageWidth: "md:min-w-[calc(var(--name)+34rem+2px)]",
      }}
    />
  );
}

export function PageScrollSevenColumns(props: TableProps) {
  return (
    <RefinedTable
      {...props}
      layout={{
        ...wideLayout,
        sheet: { scroller: "", table: "@2xl:min-w-[calc(var(--name)+54rem)]", toggle: "hidden" },
        pageWidth: "md:min-w-[calc(var(--name)+54rem+2px)]",
      }}
    />
  );
}
