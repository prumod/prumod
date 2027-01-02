import { Button } from "@ui-sdk/react/button";
import { Fragment, useEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import type { ConcursoGroup } from "../../../shared/modules/discovery/discovery.js";
import { CommentedMark } from "../components/context/commentedMark.js";
import { LoteCategoriaCell } from "../components/loteCategoria.js";
import type { SetCategoria } from "../components/loteCategoria.js";
import { RecolhaNoticeView } from "../components/loteTable.js";
import type { LoteTableViewModel } from "../viewModels/loteTable.viewModel.js";
import {
  concursoRowOf,
  identicalNotes,
  listLotesOf,
  loteRowsOf,
  lotesName,
  type NovoLote,
} from "./model.js";
import type { PrototypeOptions } from "../prototypeSearch.js";
import {
  Legend,
  LoteNumbers,
  Mark,
  modifiersOf,
  rowTone,
  type MarkKind,
  type NovoSelection,
} from "./parts.js";

const head =
  "sticky top-0 z-10 border-r border-line bg-panel2 px-3 py-2 text-xs font-semibold text-muted last:rounded-tr-lg last:border-r-0";

const cell =
  "border-b border-line px-3 align-top @2xl:border-r @2xl:border-line @2xl:last:border-r-0 @max-2xl:border-0 @max-2xl:p-0";

const grid =
  "@max-2xl:grid @max-2xl:grid-cols-2 @max-2xl:gap-x-3 @max-2xl:gap-y-2 @max-2xl:px-4 @max-2xl:py-3";

const columns = [
  { name: "Entrega", width: "w-36", numeric: false },
  { name: "Local", width: "w-36", numeric: false },
  { name: "Execução", width: "w-32", numeric: true },
  { name: "Valor", width: "w-32", numeric: true },
] as const;

function CellLabel({ name }: { name: string }) {
  return <span className="block text-xs font-normal text-muted @2xl:hidden">{name}</span>;
}

function Value({ text, absent }: { text: ReactNode | null; absent: string }) {
  return text ?? <span className="font-normal text-muted">{absent}</span>;
}

type Props = {
  groups: readonly ConcursoGroup[];
  table: LoteTableViewModel;
  options: PrototypeOptions;
  selection: NovoSelection;
  onOpen: (concursoId: string) => void;
  onSetCategoria?: SetCategoria;
  commentedLoteIds: ReadonlySet<string>;
};

export function listRowIds(
  groups: readonly ConcursoGroup[],
  expanded: ReadonlySet<string>,
  groupIdentical: boolean,
): string[][] {
  return groups.flatMap((group) => {
    if (group.facts.count === 1) return group.lotes.map((lote) => [lote.id]);

    if (!expanded.has(group.concursoId)) return [];

    return loteRowsOf(listLotesOf(group), groupIdentical).map((row) => row.map((lote) => lote.id));
  });
}

export function NovoListView({
  groups,
  table,
  options,
  selection,
  onOpen,
  onSetCategoria,
  commentedLoteIds,
}: Props) {
  const tableRef = useRef<HTMLTableElement>(null);
  const { focus } = selection;
  const selectable = !options.selectInConcurso;

  useEffect(() => {
    const element = tableRef.current;

    if (focus === null || element === null || !element.contains(document.activeElement)) return;

    element.querySelector<HTMLElement>(`tr[data-lote-id="${focus}"]`)?.focus();
  }, [focus]);

  const visible = listRowIds(groups, selection.expanded, options.groupIdentical).map(
    (ids) => ids[0],
  );

  const tabStop = focus !== null && visible.includes(focus) ? focus : (visible[0] ?? null);
  const several = groups.filter((group) => group.facts.count > 1).map((group) => group.concursoId);
  const allOpen = several.every((id) => selection.expanded.has(id));

  const kinds: MarkKind[] = [
    ...(groups.some((group) => group.alterado) ? ["altered" as const] : []),
    ...(groups.some((group) => group.estado === "prazoTerminado") ? ["expired" as const] : []),
    ...(groups.some((group) => group.lotes.some((lote) => lote.warnings.length > 0))
      ? ["warned" as const]
      : []),
  ];

  function handleKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    if (
      !selectable ||
      !(event.target instanceof HTMLTableRowElement) ||
      event.target.dataset["loteId"] === undefined
    )
      return;

    if (selection.onKey(event.key, modifiersOf(event))) event.preventDefault();
  }

  function rowProps(ids: readonly string[], concursoId: string, label: string) {
    if (!selectable)
      return { onClick: () => onOpen(concursoId), className: `cursor-pointer ${rowTone(false)}` };

    const id = ids[0];
    const selected = ids.every((each) => selection.selected.has(each));

    return {
      "data-lote-id": id,
      "aria-label": label,
      "aria-selected": selected,
      tabIndex: id === tabStop ? 0 : -1,
      className: `cursor-default select-none ${rowTone(selected)}`,
      onMouseDown: (event: { shiftKey: boolean; preventDefault(): void }) => {
        if (event.shiftKey) event.preventDefault();
      },
      onClick: (event: Parameters<typeof modifiersOf>[0]) =>
        selection.onClick(id, modifiersOf(event)),
      onDoubleClick: () => selection.onDoubleClick(concursoId),
      onFocus: () => selection.onFocus(id),
    };
  }

  function concursoRows(group: ConcursoGroup) {
    const row = concursoRowOf(group);
    const single = group.facts.count === 1;
    const open = !single && selection.expanded.has(group.concursoId);
    const lotesId = `lotes-${group.concursoId}`;
    const lotes = listLotesOf(group);
    const singleIds = lotes.map((lote) => lote.id);

    const warned =
      row.avisos.length > 0 ? <Mark kind="warned" label={row.avisos.join("; ")} /> : null;

    const shared =
      single && selectable
        ? rowProps(singleIds, group.concursoId, `Lote ${lotes[0].numero} de «${group.titulo}»`)
        : {
            className: selectable ? "" : `cursor-pointer ${rowTone(false)}`,
            onClick: selectable ? undefined : () => onOpen(group.concursoId),
            onDoubleClick: selectable ? () => onOpen(group.concursoId) : undefined,
          };

    const singleDetail = single && !options.categoriaOnlyInConcurso;
    const bare = singleDetail ? "@2xl:border-b-0" : "";

    return (
      <Fragment key={group.concursoId}>
        <tbody aria-label={group.titulo} className="@max-2xl:block">
          <tr
            {...shared}
            className={`${singleDetail ? "" : "@max-2xl:border-b @max-2xl:border-line"} ${grid} ${shared.className}`}
          >
            <th
              scope="row"
              className={`border-b border-line align-top font-normal @2xl:border-r @2xl:py-3 @2xl:pr-3 @2xl:pl-4 @max-2xl:col-span-2 @max-2xl:border-0 @max-2xl:p-0 ${bare}`}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 grow">
                  <span className="flex items-start">
                    {single && selectable ? (
                      <span
                        title={group.titulo}
                        className="line-clamp-2 min-w-0 text-left font-semibold text-fg wrap-anywhere"
                      >
                        {group.titulo}
                      </span>
                    ) : (
                      <button
                        type="button"
                        title={group.titulo}
                        className="m-0 line-clamp-2 min-w-0 rounded-none border-0 bg-transparent p-0 text-left font-semibold text-fg wrap-anywhere hover:text-accent"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(group.concursoId);
                        }}
                      >
                        {group.titulo}
                      </button>
                    )}
                    {group.alterado ? <Mark kind="altered" label="Concurso alterado" /> : null}
                    {single && singleIds.some((id) => commentedLoteIds.has(id)) ? (
                      <CommentedMark />
                    ) : null}
                  </span>
                  <p className="m-0 mt-1 line-clamp-1 max-w-none text-xs text-muted">
                    {group.estado === "intencaoCancelamento" ? (
                      <span className="text-amber">Intenção de cancelamento · </span>
                    ) : null}
                    {row.entidade}
                  </p>
                  {single ? null : (
                    <div className="mt-2 flex items-center">
                      <Button
                        aria-label={`${open ? "Recolher" : "Expandir"} o grupo «${group.titulo}»`}
                        aria-expanded={open}
                        aria-controls={open ? lotesId : undefined}
                        onClick={(event) => {
                          event.stopPropagation();
                          selection.onToggleGroup(group.concursoId);
                        }}
                        className="m-0 inline-flex items-center gap-1.5 rounded-[5px] border border-line bg-panel px-2 py-1 text-xs font-semibold whitespace-nowrap text-fg hover:border-accent"
                      >
                        <span aria-hidden="true" className="w-3 text-muted">
                          {open ? "▾" : "▸"}
                        </span>
                        {row.lotesText}
                      </Button>
                      {warned}
                    </div>
                  )}
                </div>
              </div>
            </th>
            <td className={`whitespace-nowrap tabular-nums @2xl:py-3 ${cell} ${bare}`}>
              <CellLabel name="Entrega" />
              <Value text={row.entrega} absent="Na plataforma" />
              {group.estado === "prazoTerminado" ? (
                <Mark kind="expired" label="Prazo terminado" />
              ) : null}
              {row.hora === null ? null : (
                <span className="block text-xs text-muted">{row.hora}</span>
              )}
            </td>
            <td className={`@2xl:py-3 ${cell} ${bare}`}>
              <CellLabel name="Local" />
              <Value text={row.local} absent="Indeterminado" />
              {single ? warned : null}
            </td>
            <td className={`tabular-nums @2xl:py-3 @2xl:text-right ${cell} ${bare}`}>
              <CellLabel name="Execução" />
              <Value text={row.execucao} absent="Não indicado" />
            </td>
            <td className={`font-semibold tabular-nums @2xl:py-3 @2xl:text-right ${cell} ${bare}`}>
              <CellLabel name="Valor" />
              <Value text={row.valor} absent="Não indicado" />
            </td>
          </tr>
          {singleDetail ? detailRow(singleIds, lotes[0], shared) : null}
        </tbody>
        {open ? (
          <>
            {options.groupIdentical || identicalNotes(lotes).length === 0 ? null : (
              <tbody className="bg-panel2 text-xs @max-2xl:block">
                <tr className="@max-2xl:block">
                  <td
                    colSpan={5}
                    className="border-b border-line px-4 py-1.5 text-muted @max-2xl:block"
                  >
                    {identicalNotes(lotes).join(" ")}
                  </td>
                </tr>
              </tbody>
            )}
            {loteRowsOf(lotes, options.groupIdentical).map((row, index) =>
              loteRows(group, row, index === 0 ? lotesId : undefined),
            )}
          </>
        ) : null}
      </Fragment>
    );
  }

  function detailRow(
    ids: readonly string[],
    lote: NovoLote,
    props: { className: string; onClick?: ReturnType<typeof rowProps>["onClick"] },
  ) {
    return (
      <tr
        className={`cursor-default text-xs @max-2xl:block ${props.className}`}
        onClick={props.onClick}
      >
        <td
          colSpan={5}
          className="border-b border-line px-4 pt-0 pb-2.5 @max-2xl:block @max-2xl:border-b"
        >
          <div className={`flex flex-wrap gap-x-10 gap-y-2 ${selectable ? "@2xl:pl-6" : ""}`}>
            <div>
              <span className="block text-muted">Categoria</span>
              <LoteCategoriaCell
                categoria={lote.categoria}
                onSet={
                  onSetCategoria === undefined
                    ? undefined
                    : (_, categoria) => ids.forEach((id) => onSetCategoria(id, categoria))
                }
              />
            </div>
            <div>
              <span className="block text-muted">Distância</span>
              <span className="tabular-nums">{lote.distancia}</span>
            </div>
          </div>
        </td>
      </tr>
    );
  }

  function loteRows(group: ConcursoGroup, row: NovoLote[], anchor: string | undefined) {
    const [lote] = row;
    const ids = row.map((each) => each.id);
    const name = lotesName(row);
    const label = `${name} de «${group.titulo}»`;
    const props = rowProps(ids, group.concursoId, label);
    const detail = !options.categoriaOnlyInConcurso;
    const edge = detail ? "@2xl:border-b-0" : "";

    return (
      <tbody key={lote.id} id={anchor} className="bg-panel2 text-xs @max-2xl:block">
        <tr {...props} className={`${grid} ${props.className}`}>
          <th
            scope="row"
            className={`border-b border-line align-top font-normal @2xl:border-r @2xl:py-2.5 @2xl:pr-3 @2xl:pl-4 @max-2xl:col-span-2 @max-2xl:border-0 @max-2xl:p-0 ${edge}`}
          >
            <div className="flex items-start gap-2">
              <div className="min-w-0">
                <span className="mr-1.5 inline-flex items-center rounded-[5px] border border-line bg-panel px-1.5 py-0.5 font-semibold whitespace-nowrap tabular-nums">
                  <LoteNumbers lotes={row} />
                </span>
                {ids.some((id) => commentedLoteIds.has(id)) ? <CommentedMark /> : null}
                {lote.avisos.length > 0 ? (
                  <Mark kind="warned" label={lote.avisos.join("; ")} />
                ) : null}
                <span className="mt-1 block wrap-anywhere">{lote.obra}</span>
                {row.length > 1 ? (
                  <span className="block text-muted">Iguais nos dados do anúncio</span>
                ) : null}
              </div>
            </div>
          </th>
          <td className={`@max-2xl:hidden ${cell} ${edge}`} />
          <td className={`@max-2xl:col-span-2 @2xl:py-2.5 ${cell} ${edge}`}>
            <CellLabel name="Local" />
            <Value text={lote.local} absent="Indeterminado" />
          </td>
          <td className={`tabular-nums @2xl:py-2.5 @2xl:text-right ${cell} ${edge}`}>
            <CellLabel name="Execução" />
            <Value text={lote.execucao} absent="Não indicado" />
          </td>
          <td className={`font-semibold tabular-nums @2xl:py-2.5 @2xl:text-right ${cell} ${edge}`}>
            <CellLabel name="Valor" />
            <Value text={lote.valor} absent="Não indicado" />
          </td>
        </tr>
        {detail ? detailRow(ids, lote, props) : null}
      </tbody>
    );
  }

  return (
    <>
      {table.recolha === null ? null : <RecolhaNoticeView notice={table.recolha} />}
      {table.empty === null ? null : <p>{table.empty}</p>}
      {groups.length === 0 ? null : (
        <div className="@container">
          <div className="mb-2 flex items-center gap-3">
            <Legend kinds={kinds} />
            {several.length === 0 ? null : (
              <button
                type="button"
                className="m-0 ml-auto shrink-0 border-0 bg-transparent p-0 text-sm text-accent"
                onClick={() => selection.onExpandAll(allOpen ? [] : several)}
              >
                {allOpen ? "Fechar todos os lotes" : "Abrir todos os lotes"}
              </button>
            )}
          </div>
          <div className="rounded-lg border border-line bg-panel">
            <table
              ref={tableRef}
              role={selectable ? "grid" : undefined}
              aria-label="Concursos"
              aria-multiselectable={selectable || undefined}
              onKeyDown={handleKeyDown}
              className="table-fixed border-separate border-spacing-0 text-sm @max-2xl:block"
            >
              <thead className="@max-2xl:hidden">
                <tr>
                  <th scope="col" className={`rounded-tl-lg pl-4! text-left ${head}`}>
                    Obra
                  </th>
                  {columns.map((column) => (
                    <th
                      key={column.name}
                      scope="col"
                      className={`${column.width} ${column.numeric ? "text-right" : "text-left"} ${head}`}
                    >
                      {column.name}
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map(concursoRows)}
            </table>
          </div>
        </div>
      )}
    </>
  );
}
