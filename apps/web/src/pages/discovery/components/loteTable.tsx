import { Button } from "@ui-sdk/react/button";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { CommentedMark } from "./context/commentedMark.js";
import { LoteCategoriaCell } from "./loteCategoria.js";
import type { SetCategoria } from "./loteCategoria.js";
import type { Modifiers } from "./selection/SelectionGestures.js";
import type {
  ConcursoGroupViewModel,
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

const emptySelectedIds: ReadonlySet<string> = new Set();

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

export type TableSelection = {
  readonly selected: ReadonlySet<string>;
  readonly focus: string | null;
  readonly expanded: ReadonlySet<string>;
  onClick(loteId: string, modifiers: Modifiers): void;
  onFocus(loteId: string): void;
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

const ConcursoGroup = memo(function ConcursoGroup({
  group,
  expanded,
  selectedKey,
  tabStopLoteId,
  commentedLoteIds,
  onOpen,
  onSetCategoria,
  onToggleGroup,
  onRowMouseDown,
  onRowClick,
  onRowDoubleClick,
  onRowFocus,
}: {
  group: ConcursoGroupViewModel;
  expanded: boolean;
  selectedKey: string;
  tabStopLoteId: string | null;
  commentedLoteIds: ReadonlySet<string>;
  onOpen: (concursoId: string) => void;
  onSetCategoria?: SetCategoria;
  onToggleGroup: (concursoId: string) => void;
  onRowMouseDown: (loteId: string, event: MouseEvent<HTMLTableRowElement>) => void;
  onRowClick: (loteId: string, event: MouseEvent<HTMLTableRowElement>) => void;
  onRowDoubleClick: (concursoId: string) => void;
  onRowFocus: (loteId: string) => void;
}) {
  const collapsed = !expanded;
  const selectedIds = selectedKey === "" ? emptySelectedIds : new Set(selectedKey.split("\0"));

  return (
    <tbody aria-label={group.titulo}>
      <tr className="bg-panel2">
        <th scope="rowgroup" colSpan={columns.length}>
          <span className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span className="flex items-baseline gap-2">
              <Button
                aria-label={`${collapsed ? "Expandir" : "Recolher"} o grupo «${group.titulo}»`}
                aria-expanded={!collapsed}
                onClick={() => onToggleGroup(group.concursoId)}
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
            const selected = selectedIds.has(lote.id);

            return (
              <tr
                key={lote.numero}
                data-lote-id={lote.id}
                aria-label={`Lote ${lote.numero} de «${group.titulo}»`}
                aria-selected={selected}
                tabIndex={lote.id === tabStopLoteId ? 0 : -1}
                className={`cursor-default select-none ${selected ? rowTone.selected : rowTone.idle}`}
                onMouseDown={(event) => onRowMouseDown(lote.id, event)}
                onClick={(event) => onRowClick(lote.id, event)}
                onDoubleClick={() => onRowDoubleClick(group.concursoId)}
                onFocus={() => onRowFocus(lote.id)}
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
                  <LoteCategoriaCell categoria={lote.categoria} onSet={onSetCategoria} />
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
});

export const LoteTableView = memo(function LoteTableView({
  table,
  onOpen,
  onSetCategoria,
  selection,
  commentedLoteIds,
}: {
  table: LoteTableViewModel;
  onOpen: (concursoId: string) => void;
  onSetCategoria?: SetCategoria;
  selection: TableSelection;
  commentedLoteIds: ReadonlySet<string>;
}) {
  const tableRef = useRef<HTMLTableElement>(null);
  const selectionRef = useRef(selection);
  const pointerDownLoteId = useRef<string | null>(null);
  const { focus } = selection;

  useLayoutEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    const element = tableRef.current;

    if (focus === null || element === null || !element.contains(document.activeElement)) return;

    element.querySelector<HTMLElement>(`tr[data-lote-id="${focus}"]`)?.focus();
  }, [focus]);

  const visible = useMemo(
    () =>
      table.groups
        .filter((group) => selection.expanded.has(group.concursoId))
        .flatMap((group) => group.lotes.map((lote) => lote.id)),
    [table.groups, selection.expanded],
  );

  const tabStop = focus !== null && visible.includes(focus) ? focus : (visible[0] ?? null);

  const handleToggleGroup = useCallback((concursoId: string) => {
    selectionRef.current.onToggleGroup(concursoId);
  }, []);

  const handleRowMouseDown = useCallback(
    (loteId: string, event: MouseEvent<HTMLTableRowElement>) => {
      if (event.shiftKey) event.preventDefault();

      if (event.target instanceof Element && event.target.closest("button") !== null) return;

      pointerDownLoteId.current = loteId;
    },
    [],
  );

  const handleRowClick = useCallback((loteId: string, event: MouseEvent<HTMLTableRowElement>) => {
    pointerDownLoteId.current = null;
    selectionRef.current.onClick(loteId, modifiersOf(event));
  }, []);

  const handleRowDoubleClick = useCallback((concursoId: string) => {
    selectionRef.current.onDoubleClick(concursoId);
  }, []);

  const handleRowFocus = useCallback((loteId: string) => {
    if (pointerDownLoteId.current === loteId) {
      pointerDownLoteId.current = null;

      return;
    }

    selectionRef.current.onFocus(loteId);
  }, []);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLTableElement>) => {
    if (
      !(event.target instanceof HTMLTableRowElement) ||
      event.target.dataset["loteId"] === undefined
    )
      return;

    if (selectionRef.current.onKey(event.key, modifiersOf(event))) event.preventDefault();
  }, []);

  return (
    <>
      {table.recolha === null ? null : <RecolhaNoticeView notice={table.recolha} />}
      {table.empty === null ? null : <p>{table.empty}</p>}
      {table.groups.length === 0 ? null : (
        <div className="overflow-x-auto">
          <table
            ref={tableRef}
            role="grid"
            aria-label="Concursos"
            aria-multiselectable="true"
            onKeyDown={handleKeyDown}
            className="min-w-full rounded-lg border border-line bg-panel text-sm"
          >
            {table.groups.map((group) => {
              const expanded = selection.expanded.has(group.concursoId);

              const selectedKey =
                expanded && selection.selected.size > 0
                  ? group.lotes
                      .filter((lote) => selection.selected.has(lote.id))
                      .map((lote) => lote.id)
                      .join("\0")
                  : "";

              const tabStopLoteId =
                expanded && tabStop !== null && group.lotes.some((lote) => lote.id === tabStop)
                  ? tabStop
                  : null;

              return (
                <ConcursoGroup
                  key={group.concursoId}
                  group={group}
                  expanded={expanded}
                  selectedKey={selectedKey}
                  tabStopLoteId={tabStopLoteId}
                  commentedLoteIds={commentedLoteIds}
                  onOpen={onOpen}
                  onSetCategoria={onSetCategoria}
                  onToggleGroup={handleToggleGroup}
                  onRowMouseDown={handleRowMouseDown}
                  onRowClick={handleRowClick}
                  onRowDoubleClick={handleRowDoubleClick}
                  onRowFocus={handleRowFocus}
                />
              );
            })}
          </table>
        </div>
      )}
    </>
  );
});
