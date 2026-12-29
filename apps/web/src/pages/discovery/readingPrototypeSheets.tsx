import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";
import type { PrototypeConcurso } from "./readingPrototypeData.js";
import { DetailRow, entryAnchor, lotesOf } from "./readingPrototypeLists.js";
import type { Entry, TableProps } from "./readingPrototypeLists.js";
import {
  amountOf,
  deadlineOf,
  durationOf,
  factOf,
  shortDate,
  stated,
} from "./readingPrototypeShapes.js";

const route = getRouteApi("/prototype/mix");

const card = "rounded-lg border border-line bg-panel";

export function rowTone(selected: readonly number[], index: number) {
  return selected.includes(index) ? "bg-accent-soft" : "hover:bg-panel2";
}

export function deliveryText(concurso: PrototypeConcurso) {
  const deadline = deadlineOf(concurso);

  return deadline ? shortDate(deadline) : undefined;
}

type SheetColumn = {
  readonly name: string;
  readonly read: (concurso: PrototypeConcurso) => string | undefined;
  readonly order?: (concurso: PrototypeConcurso) => number | undefined;
};

const sheetColumns: readonly SheetColumn[] = [
  { name: "Obra", read: (concurso) => concurso.titulo },
  {
    name: "Valor",
    read: (concurso) => stated(concurso.valor),
    order: (concurso) => amountOf(concurso.valor),
  },
  {
    name: "Entrega",
    read: deliveryText,
    order: (concurso) => deadlineOf(concurso)?.order,
  },
  {
    name: "Execução",
    read: durationOf,
    order: (concurso) => amountOf(concurso.lotes[0].prazo),
  },
  {
    name: "Lotes",
    read: (concurso) => String(concurso.lotes.length),
    order: (concurso) => concurso.lotes.length,
  },
  { name: "Concelho", read: (concurso) => stated(concurso.concelho) },
  {
    name: "Distância",
    read: (concurso) => stated(concurso.distancia),
    order: (concurso) => Number.parseFloat(concurso.distancia) || undefined,
  },
  { name: "Estado", read: (concurso) => factOf(concurso, "Estado") },
  { name: "Entidade adjudicante", read: (concurso) => factOf(concurso, "Entidade adjudicante") },
];

function compareBy(column: SheetColumn, direction: 1 | -1) {
  return (a: Entry, b: Entry) => {
    if (!column.order)
      return (
        direction *
        (column.read(a.concurso) ?? "").localeCompare(column.read(b.concurso) ?? "", "pt-PT")
      );

    const left = column.order(a.concurso);
    const right = column.order(b.concurso);

    if (left === undefined) return right === undefined ? 0 : 1;

    return right === undefined ? -1 : direction * (left - right);
  };
}

type Sort = { readonly name: string; readonly direction: 1 | -1 };

function useSheetSort(entries: readonly Entry[]) {
  const [sort, setSort] = useState<Sort>();
  const column = sheetColumns.find((each) => each.name === sort?.name);

  function sortBy(name: string) {
    setSort({ name, direction: sort?.name === name && sort.direction === 1 ? -1 : 1 });
  }

  return {
    sort,
    sortBy,
    sorted: sort && column ? entries.toSorted(compareBy(column, sort.direction)) : entries,
  };
}

function ariaSort(sort: Sort | undefined, name: string) {
  if (sort?.name !== name) return undefined;

  return sort.direction === 1 ? "ascending" : "descending";
}

function sortArrow(sort: Sort | undefined, name: string) {
  if (sort?.name !== name) return null;

  return sort.direction === 1 ? " ↑" : " ↓";
}

const [, ...figures] = sheetColumns;

export function SheetTable({ entries, onOpen, selected = [], detail }: TableProps) {
  const { sorted, sort, sortBy } = useSheetSort(entries);

  return (
    <div className={`@container overflow-x-auto ${card}`}>
      <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            {sheetColumns.map((column) => (
              <th
                key={column.name}
                scope="col"
                aria-sort={ariaSort(sort, column.name)}
                className="border-r border-line bg-panel2 p-0 whitespace-nowrap first:sticky first:left-0 first:z-10 last:border-r-0"
              >
                <button
                  className="m-0 w-full rounded-none bg-transparent px-3 py-2 text-left font-semibold text-muted"
                  onClick={() => sortBy(column.name)}
                >
                  {column.name}
                  {sortArrow(sort, column.name)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((entry) => {
            const { concurso } = entry;
            const current = selected.includes(entry.index);

            return [
              <tr
                key={entry.index}
                id={entryAnchor(entry.index)}
                aria-current={current || undefined}
                className={`group cursor-pointer ${rowTone(selected, entry.index)}`}
                onClick={() => onOpen(entry.index)}
              >
                <td
                  className={`sticky left-0 w-44 max-w-44 border-r border-line px-3 py-2 @2xl:w-80 @2xl:max-w-80 ${current ? "bg-accent-soft" : "bg-panel group-hover:bg-panel2"}`}
                >
                  <button
                    title={concurso.titulo}
                    className="m-0 block w-full truncate rounded-none bg-transparent p-0 text-left font-semibold text-fg hover:text-accent"
                  >
                    {concurso.titulo}
                  </button>
                </td>
                {figures.map((column) => (
                  <td
                    key={column.name}
                    className={`border-r border-line px-3 py-2 whitespace-nowrap tabular-nums last:border-r-0 ${column.order ? "text-right" : ""}`}
                  >
                    {column.read(concurso) ?? <span className="text-muted">—</span>}
                  </td>
                ))}
              </tr>,
              entry.index === selected[0] ? (
                <DetailRow key="detail" columns={sheetColumns.length}>
                  {detail}
                </DetailRow>
              ) : null,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

const sheetFrame = `@container overflow-x-auto ${card}`;

const sheetTable = "w-max min-w-full border-separate border-spacing-0 text-xs";

function SheetName({ concurso, className }: { concurso: PrototypeConcurso; className: string }) {
  return (
    <button
      title={concurso.titulo}
      className={`m-0 w-full rounded-none bg-transparent p-0 text-left font-semibold text-fg wrap-anywhere hover:text-accent ${className}`}
    >
      {concurso.titulo}
    </button>
  );
}

function SheetRow({
  entry,
  selected,
  onOpen,
  name,
  children,
}: {
  entry: Entry;
  selected: readonly number[];
  onOpen: (index: number) => void;
  name: string;
  children: ReactNode;
}) {
  const current = selected.includes(entry.index);

  return (
    <tr
      id={entryAnchor(entry.index)}
      aria-current={current || undefined}
      className={`group cursor-pointer ${rowTone(selected, entry.index)}`}
      onClick={() => onOpen(entry.index)}
    >
      <td
        className={`border-r border-line px-2.5 py-2 align-top ${name} ${current ? "bg-accent-soft" : "bg-panel group-hover:bg-panel2"}`}
      >
        <div className="leading-[1.4]">
          <SheetName concurso={entry.concurso} className="line-clamp-4" />
        </div>
      </td>
      {children}
    </tr>
  );
}

function SortHead({
  names,
  sort,
  onSort,
  className = "",
}: {
  names: readonly string[];
  sort: Sort | undefined;
  onSort: (name: string) => void;
  className?: string;
}) {
  return (
    <th
      scope="col"
      aria-sort={names.map((name) => ariaSort(sort, name)).find(Boolean)}
      className={`border-r border-line bg-panel2 px-2.5 py-1.5 align-top whitespace-nowrap last:border-r-0 ${className}`}
    >
      {names.map((name, position) => (
        <button
          key={name}
          className={`m-0 block rounded-none bg-transparent p-0 py-0.5 text-left text-muted ${position === 0 ? "font-semibold" : "font-normal"}`}
          onClick={() => onSort(name)}
        >
          {name}
          <span className="inline-block w-4">{sortArrow(sort, name)}</span>
        </button>
      ))}
    </th>
  );
}

function FigureCells({ concurso }: { concurso: PrototypeConcurso }) {
  return figures.map((column) => (
    <td
      key={column.name}
      className={`border-r border-line px-2.5 py-2 align-top tabular-nums last:border-r-0 ${column.order ? "text-right whitespace-nowrap" : ""}`}
    >
      <span className={column.order ? "" : "block w-max max-w-48"}>
        {column.read(concurso) ?? <span className="text-muted">—</span>}
      </span>
    </td>
  ));
}

export function NarrowNameSheet({ entries, onOpen, selected = [], detail }: TableProps) {
  const { sorted, sort, sortBy } = useSheetSort(entries);

  const name = "sticky left-0 w-32 min-w-32 max-w-32 @2xl:w-40 @2xl:min-w-40 @2xl:max-w-40";

  return (
    <div role="region" aria-label="Folha de concursos" className={sheetFrame}>
      <table className={sheetTable}>
        <thead>
          <tr>
            <SortHead names={["Obra"]} sort={sort} onSort={sortBy} className={`z-10 ${name}`} />
            {figures.map((column) => (
              <SortHead key={column.name} names={[column.name]} sort={sort} onSort={sortBy} />
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((entry) => [
            <SheetRow
              key={entry.index}
              entry={entry}
              selected={selected}
              onOpen={onOpen}
              name={name}
            >
              <FigureCells concurso={entry.concurso} />
            </SheetRow>,
            entry.index === selected[0] ? (
              <DetailRow key="detail" columns={sheetColumns.length}>
                {detail}
              </DetailRow>
            ) : null,
          ])}
        </tbody>
      </table>
    </div>
  );
}

export function NameAboveSheet({ entries, onOpen, selected = [], detail }: TableProps) {
  const { sorted, sort, sortBy } = useSheetSort(entries);

  return (
    <div role="region" aria-label="Folha de concursos" className={sheetFrame}>
      <table className={sheetTable}>
        <thead>
          <tr>
            {figures.map((column) => (
              <SortHead key={column.name} names={[column.name]} sort={sort} onSort={sortBy} />
            ))}
          </tr>
        </thead>
        {sorted.map((entry) => [
          <tbody
            key={entry.index}
            id={entryAnchor(entry.index)}
            aria-current={selected.includes(entry.index) || undefined}
            className={`cursor-pointer ${rowTone(selected, entry.index)}`}
            onClick={() => onOpen(entry.index)}
          >
            <tr>
              <th scope="rowgroup" colSpan={figures.length} className="border-0 p-0">
                <div className="sticky left-0 w-[100cqw] px-2.5 pt-3 pb-1 text-sm">
                  <SheetName concurso={entry.concurso} className="line-clamp-2" />
                </div>
              </th>
            </tr>
            <tr>
              <FigureCells concurso={entry.concurso} />
            </tr>
          </tbody>,
          detail && entry.index === selected[0] ? (
            <tbody key="detail">
              <DetailRow columns={figures.length}>{detail}</DetailRow>
            </tbody>
          ) : null,
        ])}
      </table>
    </div>
  );
}

export function ShrinkingNameSheet({ entries, onOpen, selected = [], detail }: TableProps) {
  const { sorted, sort, sortBy } = useSheetSort(entries);

  const name =
    "sticky left-[calc(7rem-var(--name))] w-(--name) min-w-(--name) max-w-(--name) pl-[calc(0.625rem+min(var(--slid,0px),var(--name)-7rem))]! [&>div]:min-h-[5.6em]";

  return (
    <div
      role="region"
      aria-label="Folha de concursos"
      className={`[--name:13rem] sm:[--name:20rem] ${sheetFrame}`}
      onScroll={({ currentTarget }) =>
        currentTarget.style.setProperty("--slid", `${Math.max(0, currentTarget.scrollLeft)}px`)
      }
    >
      <table className={sheetTable}>
        <thead>
          <tr>
            <SortHead names={["Obra"]} sort={sort} onSort={sortBy} className={`z-10 ${name}`} />
            {figures.map((column) => (
              <SortHead key={column.name} names={[column.name]} sort={sort} onSort={sortBy} />
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((entry) => [
            <SheetRow
              key={entry.index}
              entry={entry}
              selected={selected}
              onOpen={onOpen}
              name={name}
            >
              <FigureCells concurso={entry.concurso} />
            </SheetRow>,
            entry.index === selected[0] ? (
              <DetailRow key="detail" columns={sheetColumns.length}>
                {detail}
              </DetailRow>
            ) : null,
          ])}
        </tbody>
      </table>
    </div>
  );
}

export function SteadySheet({ entries, onOpen, selected = [], detail }: TableProps) {
  const { sorted, sort, sortBy } = useSheetSort(entries);
  const { narrow = false } = route.useSearch();
  const navigate = route.useNavigate();
  const width = narrow ? "[--name:7rem] sm:[--name:9rem]" : "[--name:11rem] sm:[--name:20rem]";
  const name = "sticky left-0 w-(--name) min-w-(--name) max-w-(--name)";

  return (
    <>
      <p className="m-0 mb-2 max-w-none">
        <button
          aria-pressed={narrow}
          className={`m-0 border px-2.5 py-1.5 text-xs font-semibold text-fg ${narrow ? "border-accent bg-accent-soft" : "border-line bg-panel"}`}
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
      </p>
      <div role="region" aria-label="Folha de concursos" className={`${width} ${sheetFrame}`}>
        <table className={sheetTable}>
          <thead>
            <tr>
              <SortHead names={["Obra"]} sort={sort} onSort={sortBy} className={`z-10 ${name}`} />
              {figures.map((column) => (
                <SortHead key={column.name} names={[column.name]} sort={sort} onSort={sortBy} />
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((entry) => [
              <SheetRow
                key={entry.index}
                entry={entry}
                selected={selected}
                onOpen={onOpen}
                name={name}
              >
                <FigureCells concurso={entry.concurso} />
              </SheetRow>,
              entry.index === selected[0] ? (
                <DetailRow key="detail" columns={sheetColumns.length}>
                  {detail}
                </DetailRow>
              ) : null,
            ])}
          </tbody>
        </table>
      </div>
    </>
  );
}

const pairedColumns = [
  ["Valor", "Execução"],
  ["Entrega", "Estado"],
  ["Concelho", "Distância"],
  ["Entidade adjudicante", "Lotes"],
].map((names) => ({
  names,
  columns: names.flatMap((name) => sheetColumns.find((column) => column.name === name) ?? []),
}));

function pairedText(column: SheetColumn, concurso: PrototypeConcurso) {
  if (column.name === "Lotes") return lotesOf(concurso) ?? "1 lote";

  return column.read(concurso) ?? "—";
}

export function PairedSheet({ entries, onOpen, selected = [], detail }: TableProps) {
  const { sorted, sort, sortBy } = useSheetSort(entries);

  const name = "sticky left-0 w-32 min-w-32 max-w-32 @2xl:w-48 @2xl:min-w-48 @2xl:max-w-48";

  return (
    <div role="region" aria-label="Folha de concursos" className={sheetFrame}>
      <table className={sheetTable}>
        <thead>
          <tr>
            <SortHead names={["Obra"]} sort={sort} onSort={sortBy} className={`z-10 ${name}`} />
            {pairedColumns.map(({ names }) => (
              <SortHead key={names[0]} names={names} sort={sort} onSort={sortBy} />
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((entry) => [
            <SheetRow
              key={entry.index}
              entry={entry}
              selected={selected}
              onOpen={onOpen}
              name={name}
            >
              {pairedColumns.map(({ names, columns }) => (
                <td
                  key={names[0]}
                  className="border-r border-line px-2.5 py-2 align-top tabular-nums last:border-r-0"
                >
                  {columns.map((column, position) => (
                    <span
                      key={column.name}
                      className={`block w-max max-w-44 ${position === 0 ? "font-medium" : "mt-0.5 text-muted"}`}
                    >
                      {pairedText(column, entry.concurso)}
                    </span>
                  ))}
                </td>
              ))}
            </SheetRow>,
            entry.index === selected[0] ? (
              <DetailRow key="detail" columns={pairedColumns.length + 1}>
                {detail}
              </DetailRow>
            ) : null,
          ])}
        </tbody>
      </table>
    </div>
  );
}
