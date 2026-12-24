import { Button } from "@ui-sdk/react/button";
import { useEffect, useRef } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { CommentedMark } from "./context/commentedMark.js";
import { LoteCategoriaCell } from "./loteCategoria.js";
import type { SetCategoria } from "./loteCategoria.js";
import type { Modifiers } from "./selection/SelectionGestures.js";
import type {
  LoteTableViewModel,
  RecolhaNoticeViewModel,
} from "../viewModels/loteTable.viewModel.js";

const columns = [
  "Lote",
  "Obra",
  "Categoria",
  "Valor anunciado",
  "Distrito",
  "Concelho",
  "Freguesia",
  "Distância",
] as const;

/** How many rows the page remembers the height of, for the next load's placeholder: a full screen of them. */
export const REMEMBERED_ROWS = 8;

// The recolha message, or one warning with a link for each failed date of the range.
function RecolhaNoticeView({ notice }: { notice: RecolhaNoticeViewModel }) {
  if (notice.kind === "day")
    return (
      <section aria-label="Recolha" className="mb-3">
        <p className="text-amber">{notice.text}</p>
      </section>
    );

  return (
    <section aria-label="Recolha" className="mb-3">
      <p className="text-amber">{notice.title}</p>
      <ul className="list-disc pl-[34px]">
        {notice.dates.map((link) => (
          <li key={link.date}>
            <a className="underline" href={link.href}>
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the table needs to show and change the lote selection; the page holds the state. */
export type TableSelection = {
  readonly selected: ReadonlySet<string>;
  readonly focus: string | null;
  readonly expanded: ReadonlySet<string>;
  onClick(loteId: string, modifiers: Modifiers): void;
  onFocus(loteId: string): void;
  /** A key pressed on a lote row; true when it was a selection key, so the browser does nothing else. */
  onKey(key: string, modifiers: Modifiers): boolean;
  onDoubleClick(concursoId: string): void;
  onToggleGroup(concursoId: string): void;
};

function modifiersOf(event: KeyboardEvent | MouseEvent): Modifiers {
  return { ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey };
}

const rowTone = {
  selected: "bg-accent-soft shadow-[inset_3px_0_0_var(--color-accent)]",
  idle: "hover:bg-panel2",
};

// One table: each concurso is a group with its estado and prazo de entrega, then its lotes. The
// group's «Consultar» button opens the concurso in the consulta. A lote row is selected like a file
// (PRD story 24); every group starts collapsed. The selection keys act only on a
// lote row with the focus, so they never reach a text field.
export function LoteTableView({
  table,
  onOpen,
  onSetCategoria,
  selection,
  commentedLoteIds,
}: {
  table: LoteTableViewModel;
  onOpen: (concursoId: string) => void;
  /** Absent on a read-only stage: the categoria is shown and cannot be changed. */
  onSetCategoria?: SetCategoria;
  selection: TableSelection;
  /** The lotes that one of the person's comments refers to. */
  commentedLoteIds: ReadonlySet<string>;
}) {
  const tableRef = useRef<HTMLTableElement>(null);
  const { focus } = selection;

  // The keyboard moves the focus in the selection; the browser's focus follows it while it is in
  // the table, so the arrows never pull it from a field elsewhere.
  useEffect(() => {
    const element = tableRef.current;

    if (focus === null || element === null || !element.contains(document.activeElement)) return;

    element.querySelector<HTMLElement>(`tr[data-lote-id="${focus}"]`)?.focus();
  }, [focus]);

  const visible = table.groups
    .filter((group) => selection.expanded.has(group.concursoId))
    .flatMap((group) => group.lotes.map((lote) => lote.id));

  const tabStop = focus !== null && visible.includes(focus) ? focus : (visible[0] ?? null);

  function handleKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    if (
      !(event.target instanceof HTMLTableRowElement) ||
      event.target.dataset["loteId"] === undefined
    )
      return;

    if (selection.onKey(event.key, modifiersOf(event))) event.preventDefault();
  }

  return (
    <>
      {table.recolha === null ? null : <RecolhaNoticeView notice={table.recolha} />}
      {table.empty === null ? null : <p>{table.empty}</p>}
      {table.groups.length === 0 ? null : (
        <div data-size-name="table" className="overflow-x-auto">
          <table
            ref={tableRef}
            role="grid"
            aria-label="Concursos"
            aria-multiselectable="true"
            onKeyDown={handleKeyDown}
            className="min-w-full rounded-lg border border-line bg-panel text-sm"
          >
            {table.groups.map((group, index) => {
              const collapsed = !selection.expanded.has(group.concursoId);

              return (
                <tbody
                  key={group.concursoId}
                  aria-label={group.titulo}
                  // A page loads with every group collapsed, so only that height is remembered.
                  data-size-name={collapsed && index < REMEMBERED_ROWS ? `row-${index}` : undefined}
                >
                  <tr className="bg-panel2">
                    <th scope="rowgroup" colSpan={columns.length}>
                      <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <span className="flex items-baseline gap-2">
                          <Button
                            aria-label={`${collapsed ? "Expandir" : "Recolher"} o grupo «${group.titulo}»`}
                            aria-expanded={!collapsed}
                            onClick={() => selection.onToggleGroup(group.concursoId)}
                            className="m-0 w-5 rounded-[5px] border-0 bg-transparent p-0 text-muted hover:bg-panel"
                          >
                            {collapsed ? "▸" : "▾"}
                          </Button>

                          <span className="font-semibold">{group.titulo}</span>
                        </span>
                        <span className="flex flex-wrap items-center gap-x-4 text-xs text-muted">
                          <span>{group.estado}</span>
                          {group.alterado ? <span className="text-amber">Alterado</span> : null}
                          <span>{group.prazo}</span>
                          <Button
                            aria-label={`Consultar o concurso «${group.titulo}»`}
                            onClick={() => onOpen(group.concursoId)}
                          >
                            Consultar
                          </Button>
                        </span>
                      </span>
                      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-left text-xs font-normal">
                        {group.fields.map(({ label, value }) => (
                          <div key={label}>
                            <dt className="text-muted">{label}</dt>
                            <dd className="m-0 font-medium">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </th>
                  </tr>
                  {collapsed ? null : (
                    <tr>
                      {columns.map((column) => (
                        <th
                          key={column}
                          scope="col"
                          className="text-xs font-semibold whitespace-nowrap text-muted"
                        >
                          {column}
                        </th>
                      ))}
                    </tr>
                  )}
                  {collapsed
                    ? null
                    : group.lotes.map((lote) => {
                        const selected = selection.selected.has(lote.id);

                        return (
                          <tr
                            key={lote.numero}
                            data-lote-id={lote.id}
                            aria-label={`Lote ${lote.numero} de «${group.titulo}»`}
                            aria-selected={selected}
                            tabIndex={lote.id === tabStop ? 0 : -1}
                            className={`cursor-default select-none ${selected ? rowTone.selected : rowTone.idle}`}
                            onMouseDown={(event) => {
                              // Shift+click selects a range of rows, not the text between them.
                              if (event.shiftKey) event.preventDefault();
                            }}
                            onClick={(event) => selection.onClick(lote.id, modifiersOf(event))}
                            onDoubleClick={() => selection.onDoubleClick(group.concursoId)}
                            onFocus={() => selection.onFocus(lote.id)}
                          >
                            <td className="whitespace-nowrap tabular-nums">
                              {lote.numero}
                              {commentedLoteIds.has(lote.id) ? <CommentedMark /> : null}
                            </td>
                            <td className="min-w-[14rem]">
                              {lote.obra}
                              {lote.avisos.map((aviso) => (
                                <span key={aviso} className="block text-xs text-amber">
                                  ⚠ {aviso}
                                </span>
                              ))}
                            </td>
                            <td>
                              <LoteCategoriaCell
                                categoria={lote.categoria}
                                onSet={onSetCategoria}
                              />
                            </td>
                            <td className="whitespace-nowrap tabular-nums">{lote.valor}</td>
                            <td className="whitespace-nowrap">{lote.distrito}</td>
                            <td className="whitespace-nowrap">{lote.concelho}</td>
                            <td>{lote.freguesia}</td>
                            <td className="whitespace-nowrap tabular-nums">{lote.distancia}</td>
                          </tr>
                        );
                      })}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </>
  );
}
