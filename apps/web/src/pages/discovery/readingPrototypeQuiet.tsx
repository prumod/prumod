import { Fragment } from "react";
import type { ReactNode } from "react";
import { LoteLabel, LoteNumbers } from "./readingPrototypeChips.js";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { DetailRow, entryAnchor } from "./readingPrototypeLists.js";
import type { Entry, TableProps } from "./readingPrototypeLists.js";
import {
  CellLabel,
  CellValue,
  LotesButton,
  StateMark,
  cell,
  fiveColumns,
  head,
  icons,
  place,
  plainGrid,
  row,
  statesOf,
  warningText,
} from "./readingPrototypeRefined.js";
import type { ConcursoState, StateKind } from "./readingPrototypeRefined.js";
import { InlineTitle } from "./readingPrototypeInlineTitle.js";
import { factOf, loteGroupsOf } from "./readingPrototypeShapes.js";
import type { LoteGroup } from "./readingPrototypeShapes.js";
import { rowTone } from "./readingPrototypeSheets.js";

const today = Date.UTC(2026, 11, 29);

const chipLimit = 4;

const nothingExpanded: ReadonlySet<string> = new Set();

type Marks =
  | "coloured"
  | "worded"
  | "corner"
  | "muted"
  | "aligned"
  | "leading"
  | "hanging"
  | "inline"
  | "inlineRegular";

type Control = "button" | "chevron" | "gutter" | "pill" | "strip" | "chips";

type Design = {
  readonly marks: Marks;
  readonly control: Control;
  readonly lotes: "split" | "stacked";
  readonly openAll: "link" | "header";
};

type ToggleProps = {
  readonly count: number;
  readonly open: boolean;
  readonly lotesId: string;
  readonly onToggle: () => void;
};

const legendNames = {
  altered: "Alterado",
  expired: "Prazo terminado",
  warned: "Aviso nos lotes",
} as const;

const cornerLegendNames = {
  altered: "Obra: alterado",
  expired: "Entrega: prazo terminado",
  warned: "Lotes ou Local: aviso",
} as const;

const stateKinds = ["altered", "expired", "warned"] as const;

function Chevron({ open }: { readonly open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${open ? "rotate-90" : ""}`}
    >
      <path d="m4.5 2.5 3.5 3.5-3.5 3.5" />
    </svg>
  );
}

const aligned = "absolute flex flex-col items-center";

const lead = "absolute right-full flex";

function precedes(marks: Marks) {
  return marks === "leading" || marks === "hanging";
}

function isInline(marks: Marks) {
  return marks === "inline" || marks === "inlineRegular";
}

const indented = "@2xl:pl-6! @max-2xl:pl-5!";

function MutedIcon({ kind, size = 11 }: { readonly kind: StateKind; readonly size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={size > 12 ? "1.75" : "1.5"}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[kind].path} />
    </svg>
  );
}

function CornerFold() {
  return (
    <span
      aria-hidden="true"
      className="block h-2 w-2 bg-muted [clip-path:polygon(0_0,100%_0,100%_100%)]"
    />
  );
}

function Mark({
  kind,
  label,
  marks,
  besideValue = false,
}: {
  readonly kind: StateKind;
  readonly label: string;
  readonly marks: Marks;
  readonly besideValue?: boolean;
}) {
  if (marks === "worded") return null;

  if (marks === "coloured") return <StateMark kind={kind} label={label} />;

  if (isInline(marks)) {
    const regular = marks === "inlineRegular";

    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        data-state={kind}
        className={`ml-1 inline-flex h-5 shrink-0 items-center justify-center align-top ${regular ? "w-[15px]" : "w-[11px]"} ${icons[kind].tone}`}
      >
        <MutedIcon kind={kind} size={regular ? 15 : 11} />
      </span>
    );
  }

  if (marks === "aligned" || precedes(marks))
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        data-state={kind}
        className={`inline-flex h-5 shrink-0 items-center justify-center ${marks === "hanging" ? "w-[11px]" : "w-3.5"} ${icons[kind].tone}`}
      >
        <MutedIcon kind={kind} />
      </span>
    );

  const frame =
    marks === "corner"
      ? `absolute top-0 right-0 pb-1 pl-1 ${besideValue ? "@max-2xl:static @max-2xl:pt-1 @max-2xl:pl-0" : ""}`
      : "inline-flex h-5 w-3.5 shrink-0 items-center justify-center text-muted";

  return (
    <span role="img" aria-label={label} title={label} data-state={kind} className={frame}>
      {marks === "corner" ? <CornerFold /> : <MutedIcon kind={kind} />}
    </span>
  );
}

function Marked({
  state,
  marks,
  besideValue,
}: {
  readonly state: ConcursoState | undefined;
  readonly marks: Marks;
  readonly besideValue?: boolean;
}) {
  return state ? (
    <Mark kind={state.kind} label={state.label} marks={marks} besideValue={besideValue} />
  ) : null;
}

function Legend({ marks, kinds }: { readonly marks: Marks; readonly kinds: readonly StateKind[] }) {
  if (marks === "coloured" || marks === "worded") return null;

  return (
    <ul
      aria-label="Legenda"
      className="m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-0.5 p-0 text-caption text-muted"
    >
      {kinds.map((kind) => (
        <li key={kind} className="flex items-center gap-1">
          {marks === "corner" ? (
            <CornerFold />
          ) : (
            <span className={marks === "muted" ? "flex" : `flex ${icons[kind].tone}`}>
              <MutedIcon kind={kind} />
            </span>
          )}
          {marks === "corner" ? cornerLegendNames[kind] : legendNames[kind]}
        </li>
      ))}
    </ul>
  );
}

function Toggle({
  count,
  open,
  lotesId,
  onToggle,
  named = false,
  className,
  children,
}: ToggleProps & {
  readonly named?: boolean;
  readonly className: string;
  readonly children?: ReactNode;
}) {
  return (
    <button
      aria-expanded={open}
      aria-controls={open ? lotesId : undefined}
      aria-label={named ? undefined : `${count} lotes`}
      title={named ? undefined : `${open ? "Fechar" : "Abrir"} ${count} lotes`}
      className={`m-0 text-xs text-muted hover:text-fg ${className}`}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <Chevron open={open} />
      {children}
    </button>
  );
}

function ChipsToggle({
  numbers,
  ...toggle
}: ToggleProps & { readonly numbers: readonly string[] }) {
  const shown = numbers.length > chipLimit + 1 ? numbers.slice(0, chipLimit) : numbers;
  const hidden = numbers.length - shown.length;

  return (
    <Toggle
      {...toggle}
      className="-ml-1.5 inline-flex min-h-8 items-center gap-1.5 bg-transparent px-1.5 py-1 hover:bg-canvas @max-2xl:min-h-11"
    >
      <LoteNumbers numbers={shown} />
      {hidden > 0 ? <span className="whitespace-nowrap tabular-nums">+{hidden}</span> : null}
    </Toggle>
  );
}

function LotesControl({
  design,
  toggle,
  concurso,
  warned,
}: {
  readonly design: Design;
  readonly toggle: ToggleProps;
  readonly concurso: PrototypeConcurso;
  readonly warned: ConcursoState | undefined;
}) {
  if (design.control !== "button" && design.control !== "chips") return null;

  const mark = <Marked state={warned} marks={design.marks} />;
  const leading = precedes(design.marks);
  const inline = isInline(design.marks);

  return (
    <div
      className={`relative flex items-center gap-1.5 ${design.control === "chips" ? "mt-1" : "mt-2"}`}
    >
      {leading ? (
        <span
          className={`${lead} ${design.marks === "leading" ? "mr-1" : "mr-px"} top-1/2 -translate-y-1/2`}
        >
          {mark}
        </span>
      ) : null}
      {design.control === "chips" ? (
        <ChipsToggle {...toggle} numbers={concurso.lotes.map((lote) => lote.numero)} />
      ) : (
        <span className="relative inline-flex">
          <LotesButton
            {...toggle}
            suffix={inline && warned ? <span className="-ml-1.5 flex">{mark}</span> : null}
          />
          {design.marks === "corner" ? mark : null}
        </span>
      )}
      {design.marks === "corner" || design.marks === "aligned" || leading || inline ? null : mark}
      {design.marks === "worded" && warned ? (
        <span title={warned.label} className="text-xs text-muted">
          com avisos
        </span>
      ) : null}
    </div>
  );
}

function LoteRow({ group, design }: { readonly group: LoteGroup; readonly design: Design }) {
  const { avisos } = group.lote;
  const gutter = design.control === "gutter";
  const split = design.lotes === "split";

  const warning =
    avisos.length > 0 ? (
      <Mark kind="warned" label={`${group.name}: ${warningText(avisos)}`} marks={design.marks} />
    ) : null;

  const description =
    group.description ??
    (group.numbers.length > 1 ? "Iguais nos dados do anúncio" : "Sem descrição própria");

  const leading = design.marks === "leading";
  const before = precedes(design.marks);

  const columns = leading
    ? "@2xl:grid-cols-[8.75rem_minmax(0,1fr)]"
    : "@2xl:grid-cols-[7.5rem_minmax(0,1fr)]";

  const frame = split ? columns : `@2xl:py-2.5 @2xl:pr-3 ${gutter ? "@2xl:pl-10" : "@2xl:pl-4"}`;

  const guide = gutter
    ? "before:absolute before:inset-y-0 before:left-5 before:border-l before:border-line"
    : "";

  return (
    <tr
      className={`@max-2xl:relative @max-2xl:border-b @max-2xl:border-line ${row} ${plainGrid} ${gutter ? "@max-2xl:pl-11!" : ""}`}
    >
      <th
        scope="row"
        className={`relative p-0 align-top font-normal @2xl:border-r @2xl:border-line @max-2xl:col-span-2 @max-2xl:border-0 ${guide}`}
      >
        {design.marks === "aligned" ? (
          <span className={`${aligned} top-2 right-2 @max-2xl:top-0 @max-2xl:right-0`}>
            {warning}
          </span>
        ) : null}
        <div
          className={`grid gap-y-1.5 ${frame} ${design.marks === "aligned" ? "@2xl:pr-8 @max-2xl:pr-6" : ""} ${leading ? "@max-2xl:pl-5" : ""}`}
        >
          <div
            className={`flex items-start gap-1 ${split ? "@2xl:border-r @2xl:border-line @2xl:py-2.5 @2xl:pr-2 @2xl:pl-4" : ""} ${leading ? "@2xl:pl-9!" : ""}`}
          >
            {design.control === "chips" ? (
              <>
                <span className="sr-only">{group.name}</span>
                <span aria-hidden="true">
                  <LoteNumbers numbers={group.numbers} />
                </span>
              </>
            ) : (
              <span className="relative block min-w-0">
                {before ? (
                  <span
                    className={`${lead} ${design.marks === "leading" ? "mr-1" : "mr-px"} top-0`}
                  >
                    {warning}
                  </span>
                ) : null}
                <LoteLabel numbers={group.numbers} mark={isInline(design.marks) ? warning : null} />
              </span>
            )}
            {design.marks === "aligned" || isInline(design.marks) || before ? null : warning}
          </div>
          <span className={`min-w-0 wrap-anywhere ${split ? "@2xl:px-3 @2xl:py-2.5" : ""}`}>
            {description}
            {design.marks === "worded" && avisos.length > 0 ? (
              <span className="mt-1 block text-muted">{warningText(avisos)}</span>
            ) : null}
          </span>
        </div>
      </th>
      {fiveColumns.map((column) =>
        column.readLote ? (
          <td
            key={column.name}
            className={`@2xl:py-2.5 ${column.name === place.name ? "@max-2xl:col-span-2" : ""} ${column.className} ${cell} ${leading && column.mark ? indented : ""}`}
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

function ConcursoCells({
  concurso,
  states,
  marks,
}: {
  readonly concurso: PrototypeConcurso;
  readonly states: readonly ConcursoState[];
  readonly marks: Marks;
}) {
  const divided = concurso.lotes.length > 1;

  return fiveColumns.map((column) => {
    const kind = divided && column.mark === "warned" ? undefined : column.mark;
    const state = states.find((each) => each.kind === kind);
    const worded = marks === "worded" ? state : undefined;
    const time = column.note?.(concurso);
    const ended = time ? `Terminou às ${time}` : "Terminou";
    const word = worded?.kind === "expired" ? ended : "Com aviso";
    const note = worded ? word : time;

    return (
      <td
        key={column.name}
        className={`relative @2xl:py-3 ${column.className} ${cell} ${marks === "leading" && column.mark ? indented : ""}`}
      >
        <CellLabel name={column.name} />
        <span
          className={
            precedes(marks)
              ? "relative block"
              : state && marks !== "aligned" && !isInline(marks)
                ? "flex items-start gap-1"
                : ""
          }
        >
          {precedes(marks) && state ? (
            <span className={`${lead} ${marks === "leading" ? "mr-1" : "mr-px"} top-0`}>
              <Marked state={state} marks={marks} />
            </span>
          ) : null}
          <span className={`min-w-0 ${worded?.kind === "expired" ? "text-muted" : ""}`}>
            <CellValue text={column.read(concurso)} absent={column.absent} />
          </span>
          {marks === "aligned" || precedes(marks) ? null : (
            <Marked state={state} marks={marks} besideValue />
          )}
        </span>
        {marks === "aligned" && state ? (
          <span className={`${aligned} top-3 right-2 @max-2xl:top-0 @max-2xl:right-0`}>
            <Marked state={state} marks={marks} />
          </span>
        ) : null}
        {note ? (
          <span title={worded?.label} className="block text-xs text-muted">
            {note}
          </span>
        ) : null}
      </td>
    );
  });
}

function ConcursoRow({
  entry,
  onOpen,
  selected,
  design,
  open,
  onToggle,
}: {
  readonly entry: Entry;
  readonly onOpen: (index: number) => void;
  readonly selected: readonly number[];
  readonly design: Design;
  readonly open: boolean;
  readonly onToggle: () => void;
}) {
  const { concurso, index } = entry;
  const { marks, control } = design;
  const states = statesOf(concurso, today);
  const altered = states.find((state) => state.kind === "altered");
  const warned = states.find((state) => state.kind === "warned");
  const divided = concurso.lotes.length > 1;
  const gutter = control === "gutter";
  const buyer = factOf(concurso, "Entidade adjudicante");
  const lotesId = `lotes-${index}`;
  const toggle = { count: concurso.lotes.length, open, lotesId, onToggle };

  const subtitle = [altered && marks === "worded" ? "Alterado" : undefined, buyer]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <tbody
        id={entryAnchor(index)}
        aria-current={selected.includes(index) || undefined}
        className={`group cursor-pointer @max-2xl:block @max-2xl:border-b @max-2xl:border-line ${rowTone(selected, index)}`}
        onClick={() => onOpen(index)}
      >
        <tr className={`@max-2xl:relative ${row} ${plainGrid} ${gutter ? "@max-2xl:pl-11!" : ""}`}>
          <th
            scope="row"
            className={`relative align-top font-normal ${marks === "aligned" ? "@2xl:pr-8! @max-2xl:pr-6!" : ""} ${marks === "leading" ? "@2xl:pl-9! @max-2xl:pl-5!" : ""} @2xl:border-r @2xl:border-line @2xl:py-3 @2xl:pr-3 @max-2xl:col-span-2 @max-2xl:border-0 @max-2xl:p-0 ${gutter ? "@2xl:pl-10" : "@2xl:pl-4"}`}
          >
            {marks === "aligned" ? (
              <span className={`${aligned} top-3 right-2 @max-2xl:top-0 @max-2xl:right-0`}>
                <Marked state={altered} marks={marks} />
                <Marked state={warned} marks={marks} />
              </span>
            ) : null}
            {gutter && divided ? (
              <Toggle
                {...toggle}
                className="absolute inset-y-0 left-0 flex w-10 items-start justify-center rounded-none bg-transparent px-0 pt-4 pb-0 hover:bg-canvas @max-2xl:w-11"
              />
            ) : null}
            <div className="relative flex items-start gap-1.5">
              {precedes(marks) ? (
                <span className={`${lead} ${marks === "leading" ? "mr-1" : "mr-px"} top-0`}>
                  <Marked state={altered} marks={marks} />
                </span>
              ) : null}
              {isInline(marks) ? (
                <InlineTitle
                  title={concurso.titulo}
                  iconWidth={marks === "inlineRegular" ? 15 : 11}
                  mark={altered ? <Marked state={altered} marks={marks} /> : null}
                />
              ) : (
                <button
                  title={concurso.titulo}
                  className="m-0 line-clamp-2 min-w-0 rounded-none bg-transparent p-0 text-left font-semibold text-fg wrap-anywhere hover:text-accent"
                >
                  {concurso.titulo}
                </button>
              )}
              {marks === "aligned" || isInline(marks) || precedes(marks) ? null : (
                <Marked state={altered} marks={marks} />
              )}
              {gutter || control === "chevron" ? <Marked state={warned} marks={marks} /> : null}
              {control === "chevron" && divided ? (
                <Toggle
                  {...toggle}
                  className="-mt-1.5 -mr-1.5 -mb-1.5 ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center bg-transparent p-0 hover:bg-canvas @max-2xl:-mt-3 @max-2xl:-mr-3 @max-2xl:h-11 @max-2xl:w-11"
                />
              ) : null}
            </div>
            <div className="mt-1 flex items-center gap-2">
              {subtitle ? (
                <p
                  title={marks === "worded" ? altered?.label : undefined}
                  className="m-0 line-clamp-1 max-w-none min-w-0 text-xs text-muted"
                >
                  {subtitle}
                </p>
              ) : null}
              {control === "pill" && divided ? (
                <>
                  <Toggle
                    {...toggle}
                    named
                    className="relative -my-0.5 inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-line px-2 py-0 font-semibold whitespace-nowrap text-fg before:absolute before:-inset-x-1 before:-inset-y-1.5 @max-2xl:before:-inset-y-3"
                  >
                    {concurso.lotes.length} lotes
                  </Toggle>
                  <Marked state={warned} marks={marks} />
                </>
              ) : null}
            </div>
            {divided ? (
              <LotesControl design={design} toggle={toggle} concurso={concurso} warned={warned} />
            ) : null}
          </th>
          <ConcursoCells concurso={concurso} states={states} marks={marks} />
        </tr>
        {control === "strip" && divided ? (
          <tr className="@max-2xl:block">
            <td
              colSpan={fiveColumns.length + 1}
              className="bg-panel2 p-0 @max-2xl:block @max-2xl:border-0"
            >
              <div className="flex items-center">
                <Toggle
                  {...toggle}
                  named
                  className="flex h-8 grow items-center gap-1.5 rounded-none bg-transparent py-0 pr-3 pl-4 hover:bg-canvas @max-2xl:h-11"
                >
                  {concurso.lotes.length} lotes
                </Toggle>
                {warned ? (
                  <span className="flex px-3">
                    <Marked state={warned} marks={marks} />
                  </span>
                ) : null}
              </div>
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
            <LoteRow key={group.name} group={group} design={design} />
          ))}
        </tbody>
      ) : null}
    </>
  );
}

function QuietOpenAll({
  allOpen,
  onToggle,
  className,
}: {
  readonly allOpen: boolean;
  readonly onToggle: () => void;
  readonly className: string;
}) {
  const label = allOpen ? "Fechar todos os lotes" : "Abrir todos os lotes";

  return (
    <button
      aria-label={label}
      title={label}
      className={`m-0 inline-flex items-center gap-1.5 bg-transparent px-2 text-xs font-normal text-muted hover:text-fg ${className}`}
      onClick={onToggle}
    >
      <Chevron open={allOpen} />
      Todos os lotes
    </button>
  );
}

function QuietTable({
  entries,
  onOpen,
  selected = [],
  detail,
  expanded = nothingExpanded,
  onExpand,
  design,
}: TableProps & { readonly design: Design }) {
  const several = entries
    .filter(({ concurso }) => concurso.lotes.length > 1)
    .map(({ concurso }) => concurso.titulo);

  const present = new Set(
    entries.flatMap(({ concurso }) => statesOf(concurso, today).map((state) => state.kind)),
  );

  const allOpen = several.every((titulo) => expanded.has(titulo));
  const inHeader = design.openAll === "header";

  function toggle(titulo: string) {
    const others = [...expanded].filter((each) => each !== titulo);

    onExpand?.(new Set(expanded.has(titulo) ? others : [...others, titulo]));
  }

  function toggleAll() {
    onExpand?.(new Set(allOpen ? [] : several));
  }

  return (
    <div className="@container">
      <div className={`mb-2 flex items-center gap-3 ${inHeader ? "@2xl:hidden" : ""}`}>
        <Legend marks={design.marks} kinds={stateKinds.filter((kind) => present.has(kind))} />
        {several.length > 0 && !inHeader ? (
          <button
            className="m-0 ml-auto shrink-0 bg-transparent p-0 text-sm text-accent"
            onClick={toggleAll}
          >
            {allOpen ? "Fechar todos os lotes" : "Abrir todos os lotes"}
          </button>
        ) : null}
        {several.length > 0 && inHeader ? (
          <QuietOpenAll allOpen={allOpen} onToggle={toggleAll} className="ml-auto h-11" />
        ) : null}
      </div>
      <div className="rounded-lg border border-line bg-panel">
        <table className="table-fixed border-separate border-spacing-0 text-sm @max-2xl:block">
          <thead className="@max-2xl:hidden">
            <tr>
              <th
                scope="col"
                className={`rounded-tl-lg ${design.control === "gutter" ? "pl-10!" : design.marks === "leading" ? "pl-9!" : "pl-4!"} ${head}`}
              >
                {several.length > 0 && inHeader ? (
                  <span className="flex items-center justify-between gap-2">
                    Obra
                    <QuietOpenAll
                      allOpen={allOpen}
                      onToggle={toggleAll}
                      className="-my-2 -mr-2 h-8 py-0"
                    />
                  </span>
                ) : (
                  "Obra"
                )}
              </th>
              {fiveColumns.map((column) => (
                <th
                  key={column.name}
                  scope="col"
                  className={`${column.width} ${column.numeric ? "text-right" : ""} ${head} ${design.marks === "leading" && column.mark ? "pl-6!" : ""}`}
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
                  design={design}
                  open={lotes.length > 1 && expanded.has(titulo)}
                  onToggle={() => toggle(titulo)}
                />
                {detail && entry.index === selected[0] ? (
                  <tbody className="@max-2xl:block">
                    <DetailRow columns={fiveColumns.length + 1}>{detail}</DetailRow>
                  </tbody>
                ) : null}
              </Fragment>
            );
          })}
        </table>
      </div>
    </div>
  );
}

const baseDesign: Design = {
  marks: "coloured",
  control: "button",
  lotes: "split",
  openAll: "link",
};

export function WordedStates(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, marks: "worded" }} />;
}

export function CornerStates(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, marks: "corner" }} />;
}

export function MutedIconStates(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, marks: "muted" }} />;
}

export function ChevronLotes(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, control: "chevron" }} />;
}

export function GutterLotes(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, control: "gutter", lotes: "stacked" }} />;
}

export function PillLotes(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, control: "pill", lotes: "stacked" }} />;
}

export function StripLotes(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, control: "strip" }} />;
}

export function ChipLotes(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, control: "chips", lotes: "stacked" }} />;
}

export function HeaderOpenAllLotes(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, openAll: "header" }} />;
}

export function AlignedIconStates(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, marks: "aligned" }} />;
}

export function LeadingIconStates(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, marks: "leading" }} />;
}

export function HangingIconStates(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, marks: "hanging" }} />;
}

export function InlineIconStates(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, marks: "inline" }} />;
}

export function InlineRegularIconStates(props: TableProps) {
  return <QuietTable {...props} design={{ ...baseDesign, marks: "inlineRegular" }} />;
}
