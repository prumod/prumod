import { Fragment } from "react";
import { LoteLabel } from "./readingPrototypeChips.js";
import { DetailRow, OpenButton, entryAnchor } from "./readingPrototypeLists.js";
import type { Entry, TableProps } from "./readingPrototypeLists.js";
import {
  alterationsOf,
  deadlineOf,
  durationOf,
  factOf,
  loteGroupsOf,
  placeOf,
  shortDate,
  stated,
} from "./readingPrototypeShapes.js";
import { rowTone } from "./readingPrototypeSheets.js";

const card = "rounded-lg border border-line bg-panel";

const head = "sticky top-0 z-10 bg-panel2 px-3 py-2 text-xs font-semibold text-muted";

const line = "border-r border-line";

const missing = <span className="font-normal text-muted">Não indicado</span>;

const nothingExpanded: ReadonlySet<string> = new Set();

type ColumnPreset = "cols4" | "cols5Delivery" | "cols5Entity" | "cols3Compact" | "cols6Full";

function AlteredIcon({ count }: { readonly count: number }) {
  if (count === 0) return null;

  const label =
    count === 1 ? "Concurso alterado (1 alteração)" : `Concurso alterado (${count} alterações)`;

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="relative z-[1] inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber/15 text-amber"
    >
      <svg
        width="10"
        height="10"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M11.5 2.5a1.8 1.8 0 0 1 2.5 2.5L6 13l-3.5 1 1-3.5 8-8Z" />
      </svg>
    </span>
  );
}

function ObraHeader({
  entry,
  onOpen,
  showEntity,
  divided,
  open,
  lotesId,
  onToggle,
}: {
  readonly entry: Entry;
  readonly onOpen: (index: number) => void;
  readonly showEntity: boolean;
  readonly divided: boolean;
  readonly open: boolean;
  readonly lotesId: string;
  readonly onToggle: () => void;
}) {
  const { concurso } = entry;
  const changes = alterationsOf(concurso).length;
  const entity = factOf(concurso, "Entidade adjudicante");

  return (
    <>
      <div className="flex items-start gap-2">
        <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-2 flex-1" />
        <AlteredIcon count={changes} />
      </div>
      {showEntity && entity ? (
        <p className="m-0 mt-1 line-clamp-1 max-w-none text-xs text-muted">{entity}</p>
      ) : null}
      {divided ? (
        <button
          aria-expanded={open}
          aria-controls={open ? lotesId : undefined}
          className="relative z-[1] m-0 mt-2 inline-flex items-center gap-1.5 border border-line bg-panel px-2 py-1 text-xs font-semibold text-fg hover:border-accent"
          onClick={onToggle}
        >
          <span aria-hidden="true" className="w-3 text-muted">
            {open ? "▾" : "▸"}
          </span>
          {concurso.lotes.length} lotes
        </button>
      ) : null}
    </>
  );
}

function columnCountOf(preset: ColumnPreset) {
  switch (preset) {
    case "cols3Compact":
      return 3;
    case "cols4":
      return 4;
    case "cols5Delivery":
    case "cols5Entity":
      return 5;
    case "cols6Full":
      return 6;
  }
}

function ColumnTable({
  entries,
  onOpen,
  selected = [],
  detail,
  expanded = nothingExpanded,
  onExpand,
  preset,
}: TableProps & { readonly preset: ColumnPreset }) {
  const several = entries.filter(({ concurso }) => concurso.lotes.length > 1);
  const allOpen = several.every(({ concurso }) => expanded.has(concurso.titulo));
  const columns = columnCountOf(preset);
  const showEntityInObra = preset !== "cols5Entity" && preset !== "cols6Full";

  const row =
    "@max-2xl:grid @max-2xl:grid-cols-2 @max-2xl:gap-x-3 @max-2xl:gap-y-1.5 @max-2xl:px-4 @max-2xl:py-3";

  const titleCell =
    "align-top font-normal @2xl:border-r @2xl:border-line @2xl:py-3 @2xl:pr-3 @2xl:pl-4 @max-2xl:col-span-2 @max-2xl:mb-1 @max-2xl:border-0 @max-2xl:p-0";

  const cell = "px-3 py-3 align-top @max-2xl:border-0 @max-2xl:p-0";

  function toggle(titulo: string) {
    const others = [...expanded].filter((each) => each !== titulo);

    onExpand?.(new Set(expanded.has(titulo) ? others : [...others, titulo]));
  }

  return (
    <>
      {several.length > 0 ? (
        <p className="m-0 mb-2 max-w-none text-right">
          <button
            className="m-0 bg-transparent p-0 text-sm text-accent hover:underline"
            onClick={() =>
              onExpand?.(new Set(allOpen ? [] : several.map(({ concurso }) => concurso.titulo)))
            }
          >
            {allOpen ? "Fechar todos os lotes" : "Abrir todos os lotes"}
          </button>
        </p>
      ) : null}
      <div className={`@container ${card}`}>
        <table className="table-fixed border-separate border-spacing-0 text-sm @max-2xl:block">
          <thead className="@max-2xl:hidden">
            <tr>
              <th scope="col" className={`rounded-tl-lg pl-4 ${line} ${head}`}>
                Obra
              </th>
              {preset === "cols5Entity" || preset === "cols6Full" ? (
                <th scope="col" className={`w-44 ${line} ${head}`}>
                  Entidade
                </th>
              ) : null}
              {preset === "cols5Delivery" || preset === "cols6Full" ? (
                <th scope="col" className={`w-28 ${line} ${head}`}>
                  Entrega
                </th>
              ) : null}
              {preset === "cols3Compact" ? (
                <>
                  <th scope="col" className={`w-40 ${line} ${head}`}>
                    Entrega e local
                  </th>
                  <th scope="col" className={`w-36 rounded-tr-lg text-right ${head}`}>
                    Valor e prazo
                  </th>
                </>
              ) : (
                <>
                  <th scope="col" className={`w-32 ${line} ${head}`}>
                    Local
                  </th>
                  <th scope="col" className={`w-26 text-right ${line} ${head}`}>
                    Execução
                  </th>
                  <th scope="col" className={`w-32 rounded-tr-lg text-right ${head}`}>
                    Valor
                  </th>
                </>
              )}
            </tr>
          </thead>
          {entries.map((entry) => {
            const { concurso } = entry;
            const { titulo } = concurso;
            const divided = concurso.lotes.length > 1;
            const open = divided && expanded.has(titulo);
            const lotesId = `lotes-${entry.index}`;
            const deadline = deadlineOf(concurso);
            const entity = factOf(concurso, "Entidade adjudicante");

            return (
              <Fragment key={entry.index}>
                <tbody
                  id={entryAnchor(entry.index)}
                  aria-current={selected.includes(entry.index) || undefined}
                  className={`relative @max-2xl:block @max-2xl:border-b @max-2xl:border-line ${rowTone(selected, entry.index)}`}
                >
                  <tr className={row}>
                    <th scope="row" className={titleCell}>
                      <ObraHeader
                        entry={entry}
                        onOpen={onOpen}
                        showEntity={showEntityInObra}
                        divided={divided}
                        open={open}
                        lotesId={lotesId}
                        onToggle={() => toggle(titulo)}
                      />
                    </th>
                    {preset === "cols5Entity" || preset === "cols6Full" ? (
                      <td className={`text-xs text-muted ${line} ${cell}`}>
                        <span className="line-clamp-2">{entity ?? "—"}</span>
                      </td>
                    ) : null}
                    {preset === "cols5Delivery" || preset === "cols6Full" ? (
                      <td className={`whitespace-nowrap tabular-nums ${line} ${cell}`}>
                        {deadline ? shortDate(deadline) : "—"}
                        {deadline?.time ? (
                          <span className="block text-xs text-muted">{deadline.time}</span>
                        ) : null}
                      </td>
                    ) : null}
                    {preset === "cols3Compact" ? (
                      <>
                        <td className={`${line} ${cell}`}>
                          <span className="block whitespace-nowrap tabular-nums">
                            {deadline ? shortDate(deadline) : "—"}
                          </span>
                          <span className="block text-xs text-muted">
                            {stated(concurso.concelho) ?? "Vários locais"}
                          </span>
                        </td>
                        <td className={`text-right whitespace-nowrap tabular-nums ${cell}`}>
                          <span className="block font-semibold">
                            {stated(concurso.valor) ?? missing}
                          </span>
                          <span className="block text-xs text-muted">
                            {durationOf(concurso) ?? "—"}
                          </span>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className={`${line} ${cell}`}>
                          {stated(concurso.concelho) ?? "Vários locais"}
                        </td>
                        <td className={`text-right whitespace-nowrap tabular-nums ${line} ${cell}`}>
                          {durationOf(concurso) ?? "—"}
                        </td>
                        <td
                          className={`text-right font-semibold whitespace-nowrap tabular-nums ${cell}`}
                        >
                          {stated(concurso.valor) ?? missing}
                        </td>
                      </>
                    )}
                  </tr>
                </tbody>
                {open ? (
                  <tbody
                    id={lotesId}
                    aria-label={`Lotes de ${titulo}`}
                    className="cursor-pointer bg-panel2 text-xs @max-2xl:block"
                    onClick={() => onOpen(entry.index)}
                  >
                    {loteGroupsOf(concurso).map((group) => (
                      <tr
                        key={group.name}
                        className={`@max-2xl:border-b @max-2xl:border-line ${row}`}
                      >
                        <th
                          scope="row"
                          className="align-top font-normal @2xl:border-r @2xl:border-line @2xl:p-0 @max-2xl:col-span-2 @max-2xl:mb-1 @max-2xl:border-0 @max-2xl:p-0"
                        >
                          <div className="grid gap-y-1.5 @2xl:grid-cols-[7.5rem_minmax(0,1fr)]">
                            <div className="@2xl:border-r @2xl:border-line @2xl:py-2.5 @2xl:pr-2 @2xl:pl-4">
                              <LoteLabel numbers={group.numbers} />
                            </div>
                            <span className="min-w-0 wrap-anywhere @2xl:px-3 @2xl:py-2.5">
                              {group.description ??
                                (group.numbers.length > 1
                                  ? "Iguais nos dados do anúncio"
                                  : "Sem descrição própria")}
                            </span>
                          </div>
                        </th>
                        {preset === "cols5Entity" || preset === "cols6Full" ? (
                          <td className={`text-muted @2xl:py-2.5 ${line} ${cell}`}>—</td>
                        ) : null}
                        {preset === "cols5Delivery" || preset === "cols6Full" ? (
                          <td className={`text-muted @2xl:py-2.5 ${line} ${cell}`}>—</td>
                        ) : null}
                        {preset === "cols3Compact" ? (
                          <>
                            <td className={`@2xl:py-2.5 ${line} ${cell}`}>
                              {stated(group.lote.freguesia) ??
                                placeOf(group.lote) ??
                                "Vários locais"}
                            </td>
                            <td
                              className={`text-right whitespace-nowrap tabular-nums @2xl:py-2.5 ${cell}`}
                            >
                              <span className="block font-semibold">
                                {stated(group.lote.valor) ?? missing}
                              </span>
                              <span className="block text-muted">
                                {stated(group.lote.prazo) ?? "—"}
                              </span>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className={`@2xl:py-2.5 ${line} ${cell}`}>
                              {stated(group.lote.freguesia) ??
                                placeOf(group.lote) ??
                                "Vários locais"}
                            </td>
                            <td
                              className={`text-right whitespace-nowrap tabular-nums @2xl:py-2.5 ${line} ${cell}`}
                            >
                              {stated(group.lote.prazo) ?? "—"}
                            </td>
                            <td
                              className={`text-right font-semibold whitespace-nowrap tabular-nums @2xl:py-2.5 ${cell}`}
                            >
                              {stated(group.lote.valor) ?? missing}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                ) : null}
                {detail && entry.index === selected[0] ? (
                  <tbody className="@max-2xl:block">
                    <DetailRow columns={columns}>{detail}</DetailRow>
                  </tbody>
                ) : null}
              </Fragment>
            );
          })}
        </table>
      </div>
    </>
  );
}

export function CleanFourColumns(props: TableProps) {
  return <ColumnTable {...props} preset="cols4" />;
}

export function CleanFiveDelivery(props: TableProps) {
  return <ColumnTable {...props} preset="cols5Delivery" />;
}

export function CleanFiveEntity(props: TableProps) {
  return <ColumnTable {...props} preset="cols5Entity" />;
}

export function CleanThreeColumns(props: TableProps) {
  return <ColumnTable {...props} preset="cols3Compact" />;
}

export function CleanSixColumns(props: TableProps) {
  return <ColumnTable {...props} preset="cols6Full" />;
}
