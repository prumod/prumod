import { Fragment } from "react";
import { LoteLabel } from "./readingPrototypeChips.js";
import {
  Changed,
  DetailRow,
  OpenButton,
  Subtitle,
  entryAnchor,
  joined,
  lotesOf,
} from "./readingPrototypeLists.js";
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
import { deliveryText, rowTone } from "./readingPrototypeSheets.js";

const card = "rounded-lg border border-line bg-panel";

const head = "sticky top-0 z-10 bg-panel2 px-3 py-2 text-xs font-semibold text-muted";

const line = "border-r border-line";

const missing = <span className="font-normal text-muted">Não indicado</span>;

export function LinedList({ entries, onOpen, selected = [], detail }: TableProps) {
  const cell = "px-3 align-top @max-2xl:border-b-0 @max-2xl:px-0 @max-2xl:py-0.5";
  const left = `${line} @max-2xl:pr-3`;

  return (
    <div className={`@container ${card}`}>
      <table className="border-separate border-spacing-0 text-sm @max-2xl:block">
        <thead className="@max-2xl:hidden">
          <tr>
            <th scope="col" className={`rounded-tl-lg pl-4 ${line} ${head}`}>
              Obra
            </th>
            <th scope="col" className={`${line} ${head}`}>
              Entrega
            </th>
            <th scope="col" className={`${line} ${head}`}>
              Concelho
            </th>
            <th scope="col" className={`text-right ${line} ${head}`}>
              Execução
            </th>
            <th scope="col" className={`rounded-tr-lg text-right ${head}`}>
              Valor
            </th>
          </tr>
        </thead>
        <tbody className="@max-2xl:block">
          {entries.map((entry) => {
            const { concurso } = entry;
            const deadline = deadlineOf(concurso);

            return (
              <Fragment key={entry.index}>
                <tr
                  id={entryAnchor(entry.index)}
                  aria-current={selected.includes(entry.index) || undefined}
                  className={`relative @max-2xl:grid @max-2xl:grid-cols-2 @max-2xl:border-b @max-2xl:border-line @max-2xl:p-4 ${rowTone(selected, entry.index)}`}
                >
                  <td
                    className={`w-full @2xl:border-r @2xl:border-line @2xl:pl-4 @max-2xl:col-span-2 @max-2xl:mb-2 ${cell}`}
                  >
                    <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-2" />
                    <Subtitle concurso={concurso} className="line-clamp-1" />
                    <p className="m-0 mt-1 line-clamp-1 max-w-none text-xs text-muted">
                      <Changed concurso={concurso} />
                      {alterationsOf(concurso).length > 0 ? " · " : null}
                      {joined([lotesOf(concurso), factOf(concurso, "Entidade adjudicante")])}
                    </p>
                  </td>
                  <td className={`whitespace-nowrap tabular-nums ${left} ${cell}`}>
                    {deadline ? shortDate(deadline) : "—"}
                    <span className="block text-xs text-muted">{deadline?.time}</span>
                  </td>
                  <td className={`min-w-28 @max-2xl:order-last ${left} ${cell}`}>
                    {stated(concurso.concelho) ?? "Vários locais"}
                  </td>
                  <td
                    className={`text-right whitespace-nowrap tabular-nums @2xl:border-r @2xl:border-line @max-2xl:order-last ${cell}`}
                  >
                    {durationOf(concurso) ?? "—"}
                  </td>
                  <td className={`text-right font-semibold whitespace-nowrap tabular-nums ${cell}`}>
                    {stated(concurso.valor) ?? missing}
                  </td>
                </tr>
                {entry.index === selected[0] ? <DetailRow columns={5}>{detail}</DetailRow> : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const nothingExpanded: ReadonlySet<string> = new Set();

function GazetteObra({
  entry,
  onOpen,
}: {
  readonly entry: Entry;
  readonly onOpen: (index: number) => void;
}) {
  const { concurso } = entry;

  const notice =
    concurso.anuncios.find((anuncio) => anuncio.tipo === "Anúncio") ?? concurso.anuncios[0];

  const heading = notice ? `Anúncio de procedimento n.º ${notice.numero}` : concurso.titulo;
  const changes = alterationsOf(concurso).length;
  const entity = factOf(concurso, "Entidade adjudicante");

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button
          className="m-0 rounded-none bg-transparent p-0 text-left text-base font-semibold text-accent underline underline-offset-4 wrap-anywhere after:absolute after:inset-0 hover:text-fg"
          onClick={() => onOpen(entry.index)}
        >
          {heading}
        </button>
        {changes > 0 ? (
          <span className="rounded-xs bg-fg px-1.5 py-0.5 text-xs leading-none font-semibold text-panel">
            {changes === 1 ? "Alteração" : `${changes} alterações`}
          </span>
        ) : null}
      </div>
      {notice ? (
        <p className="m-0 mt-2 line-clamp-4 max-w-none leading-relaxed text-fg wrap-anywhere">
          {concurso.titulo}
        </p>
      ) : null}
      <Subtitle concurso={concurso} className="line-clamp-2 text-muted" />
      <p className="m-0 mt-2 max-w-none text-xs text-muted">
        {entity ? (
          <>
            Emitente:{" "}
            <span className="text-fg underline decoration-line underline-offset-2">{entity}</span>
            {" · "}
          </>
        ) : null}
        Entrega {deliveryText(concurso) ?? "não indicada"}
      </p>
    </>
  );
}

function CollapsibleLotes({
  entries,
  onOpen,
  selected = [],
  detail,
  expanded = nothingExpanded,
  onExpand,
  lined,
  gazette = false,
}: TableProps & { readonly lined: boolean; readonly gazette?: boolean }) {
  const between = lined ? line : "";
  const several = entries.filter(({ concurso }) => concurso.lotes.length > 1);
  const allOpen = several.every(({ concurso }) => expanded.has(concurso.titulo));

  const row =
    "@max-2xl:grid @max-2xl:grid-cols-[minmax(0,4fr)_minmax(0,4fr)_minmax(0,6fr)] @max-2xl:px-4 @max-2xl:py-3";

  const title =
    "align-top font-normal @max-2xl:col-span-3 @max-2xl:mb-2 @max-2xl:border-0 @max-2xl:p-0";

  const cell = "px-3 align-top @max-2xl:border-b-0 @max-2xl:px-2 @max-2xl:py-0";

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
              <th scope="col" className={`rounded-tl-lg pl-4 ${between} ${head}`}>
                Obra e lotes
              </th>
              <th scope="col" className={`w-34 ${between} ${head}`}>
                Local
              </th>
              <th scope="col" className={`w-28 text-right ${between} ${head}`}>
                Execução
              </th>
              <th scope="col" className={`w-34 rounded-tr-lg text-right ${head}`}>
                Valor
              </th>
            </tr>
          </thead>
          {entries.map((entry) => {
            const { concurso } = entry;
            const { titulo } = concurso;
            const divided = concurso.lotes.length > 1;
            const open = divided && expanded.has(titulo);
            const lotesId = `lotes-${entry.index}`;

            return (
              <Fragment key={entry.index}>
                <tbody
                  id={entryAnchor(entry.index)}
                  aria-current={selected.includes(entry.index) || undefined}
                  className={`relative @max-2xl:block @max-2xl:border-b @max-2xl:border-line ${rowTone(selected, entry.index)}`}
                >
                  <tr className={row}>
                    <th
                      scope="row"
                      className={`@2xl:py-3 @2xl:pr-3 @2xl:pl-4 ${lined ? "@2xl:border-r @2xl:border-line" : ""} ${title}`}
                    >
                      {gazette ? (
                        <GazetteObra entry={entry} onOpen={onOpen} />
                      ) : (
                        <>
                          <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-2" />
                          <Subtitle concurso={concurso} className="line-clamp-1" />
                          <p className="m-0 mt-1 max-w-none text-xs text-muted">
                            <Changed concurso={concurso} />
                            {alterationsOf(concurso).length > 0 ? " · " : null}
                            Entrega {deliveryText(concurso) ?? "não indicada"}
                          </p>
                        </>
                      )}
                      {divided ? (
                        <button
                          aria-expanded={open}
                          aria-controls={open ? lotesId : undefined}
                          className="relative z-[1] m-0 mt-2 inline-flex items-center gap-1.5 border border-line bg-panel px-2.5 py-1.5 text-xs font-semibold text-fg hover:border-accent"
                          onClick={() => toggle(titulo)}
                        >
                          <span aria-hidden="true" className="w-3 text-muted">
                            {open ? "▾" : "▸"}
                          </span>
                          {concurso.lotes.length} lotes
                        </button>
                      ) : null}
                    </th>
                    <td className={`@max-2xl:pl-0! ${between} ${cell}`}>
                      {stated(concurso.concelho) ?? "Vários locais"}
                    </td>
                    <td className={`text-right tabular-nums ${between} ${cell}`}>
                      {durationOf(concurso) ?? "—"}
                    </td>
                    <td
                      className={`text-right font-semibold whitespace-nowrap tabular-nums @max-2xl:pr-0! ${cell}`}
                    >
                      {stated(concurso.valor) ?? missing}
                    </td>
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
                          className={`@2xl:p-0 ${lined ? "@2xl:border-r @2xl:border-line" : ""} ${title}`}
                        >
                          <div className="grid gap-y-1.5 @2xl:grid-cols-[7.5rem_minmax(0,1fr)]">
                            <div
                              className={`@2xl:py-2.5 @2xl:pr-2 @2xl:pl-4 ${lined ? "@2xl:border-r @2xl:border-line" : ""}`}
                            >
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
                        <td className={`@2xl:py-2.5 @max-2xl:pl-0! ${between} ${cell}`}>
                          {stated(group.lote.freguesia) ?? placeOf(group.lote) ?? "Vários locais"}
                        </td>
                        <td className={`text-right tabular-nums @2xl:py-2.5 ${between} ${cell}`}>
                          {stated(group.lote.prazo) ?? "—"}
                        </td>
                        <td
                          className={`text-right font-semibold whitespace-nowrap tabular-nums @2xl:py-2.5 @max-2xl:pr-0! ${cell}`}
                        >
                          {stated(group.lote.valor) ?? missing}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                ) : null}
                {detail && entry.index === selected[0] ? (
                  <tbody className="@max-2xl:block">
                    <DetailRow columns={4}>{detail}</DetailRow>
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

export function CollapsedLotes(props: TableProps) {
  return <CollapsibleLotes {...props} lined={false} />;
}

export function LinedCollapsedLotes(props: TableProps) {
  return <CollapsibleLotes {...props} lined />;
}

export function GazetteLinedCollapsedLotes(props: TableProps) {
  return <CollapsibleLotes {...props} lined gazette />;
}
