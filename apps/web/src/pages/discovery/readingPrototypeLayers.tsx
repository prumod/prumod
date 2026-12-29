import { Fragment } from "react";
import { LoteLabel } from "./readingPrototypeChips.js";
import {
  Changes,
  Facts,
  LotesComparison,
  Timeline,
  sharedFactsOf,
} from "./readingPrototypeCompared.js";
import { DetailRow, OpenButton, Subtitle, entryAnchor } from "./readingPrototypeLists.js";
import type { Entry, TableProps } from "./readingPrototypeLists.js";
import {
  alterationsOf,
  durationOf,
  factOf,
  loteGroupsOf,
  placeOf,
  stated,
} from "./readingPrototypeShapes.js";
import { deliveryText, rowTone } from "./readingPrototypeSheets.js";
import { SheetHeading, Title, noticeFactsOf } from "./readingPrototypeUnits.js";
import type { UnitProps } from "./readingPrototypeUnits.js";

const card = "rounded-lg border border-line bg-panel";

const head = "sticky top-0 z-10 bg-panel2 px-3 py-2 text-xs font-semibold text-muted";

const line = "border-r border-line";

const missing = <span className="font-normal text-muted">Não indicado</span>;

const nothingExpanded: ReadonlySet<string> = new Set();

type TableLayers = {
  readonly lined: boolean;
  readonly gazetteHeading: boolean;
  readonly gazetteMeta: boolean;
  readonly alterationBadge: "none" | "anuncio" | "concurso";
  readonly domainLabels?: boolean;
  readonly expandableLotes: boolean;
};

const alterationLabel: Record<
  TableLayers["alterationBadge"],
  (changes: number) => string | undefined
> = {
  none: () => undefined,
  anuncio: (changes) => (changes === 1 ? "Alteração" : `${changes} alterações`),
  concurso: (changes) => (changes === 1 ? "Alterado" : `Alterado (${changes}×)`),
};

function LayeredObraCell({
  entry,
  onOpen,
  layers,
}: {
  readonly entry: Entry;
  readonly onOpen: (index: number) => void;
  readonly layers: TableLayers;
}) {
  const { concurso } = entry;

  const notice =
    concurso.anuncios.find((anuncio) => anuncio.tipo === "Anúncio") ?? concurso.anuncios[0];

  const heading = notice
    ? layers.domainLabels
      ? `Concurso · Anúncio n.º ${notice.numero}`
      : `Anúncio de procedimento n.º ${notice.numero}`
    : concurso.titulo;

  const changes = alterationsOf(concurso).length;
  const entity = factOf(concurso, "Entidade adjudicante");

  const badgeText = alterationLabel[layers.alterationBadge](changes);

  if (!layers.gazetteHeading) {
    return (
      <>
        <OpenButton entry={entry} onOpen={onOpen} className="line-clamp-2" />
        <Subtitle concurso={concurso} className="line-clamp-1" />
        {entity ? <p className="m-0 mt-1 max-w-none text-xs text-muted">{entity}</p> : null}
      </>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button
          className="m-0 rounded-none bg-transparent p-0 text-left text-base font-semibold text-accent underline underline-offset-4 wrap-anywhere after:absolute after:inset-0 hover:text-fg"
          onClick={() => onOpen(entry.index)}
        >
          {heading}
        </button>
        {badgeText && changes > 0 ? (
          <span className="rounded-xs bg-fg px-1.5 py-0.5 text-xs leading-none font-semibold text-panel">
            {badgeText}
          </span>
        ) : null}
      </div>
      {notice ? (
        <p className="m-0 mt-2 line-clamp-4 max-w-none leading-relaxed text-fg wrap-anywhere">
          {concurso.titulo}
        </p>
      ) : null}
      <Subtitle concurso={concurso} className="line-clamp-2 text-muted" />
      {layers.gazetteMeta ? (
        <p className="m-0 mt-2 max-w-none text-xs text-muted">
          {entity ? (
            <>
              {layers.domainLabels ? "Entidade adjudicante" : "Emitente"}:{" "}
              <span className="text-fg underline decoration-line underline-offset-2">{entity}</span>
              {" · "}
            </>
          ) : null}
          Entrega {deliveryText(concurso) ?? "não indicada"}
        </p>
      ) : null}
    </>
  );
}

function LayeredTable({
  entries,
  onOpen,
  selected = [],
  detail,
  expanded = nothingExpanded,
  onExpand,
  layers,
}: TableProps & { readonly layers: TableLayers }) {
  const between = layers.lined ? line : "";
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
      {layers.expandableLotes && several.length > 0 ? (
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
                {layers.expandableLotes ? "Obra e lotes" : "Obra"}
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
            const divided = layers.expandableLotes && concurso.lotes.length > 1;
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
                      className={`@2xl:py-3 @2xl:pr-3 @2xl:pl-4 ${layers.lined ? "@2xl:border-r @2xl:border-line" : ""} ${title}`}
                    >
                      <LayeredObraCell entry={entry} onOpen={onOpen} layers={layers} />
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
                          className={`@2xl:p-0 ${layers.lined ? "@2xl:border-r @2xl:border-line" : ""} ${title}`}
                        >
                          <div className="grid gap-y-1.5 @2xl:grid-cols-[7.5rem_minmax(0,1fr)]">
                            <div
                              className={`@2xl:py-2.5 @2xl:pr-2 @2xl:pl-4 ${layers.lined ? "@2xl:border-r @2xl:border-line" : ""}`}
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

export function TableLayer1(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: false,
        gazetteHeading: false,
        gazetteMeta: false,
        alterationBadge: "none",
        expandableLotes: false,
      }}
    />
  );
}

export function TableLayer2(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: true,
        gazetteHeading: false,
        gazetteMeta: false,
        alterationBadge: "none",
        expandableLotes: false,
      }}
    />
  );
}

export function TableLayer3(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: true,
        gazetteHeading: true,
        gazetteMeta: false,
        alterationBadge: "none",
        expandableLotes: false,
      }}
    />
  );
}

export function TableLayer4(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: true,
        gazetteHeading: true,
        gazetteMeta: true,
        alterationBadge: "none",
        expandableLotes: false,
      }}
    />
  );
}

export function TableLayer5(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: true,
        gazetteHeading: true,
        gazetteMeta: true,
        alterationBadge: "anuncio",
        expandableLotes: false,
      }}
    />
  );
}

export function TableLayer5Altered(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: true,
        gazetteHeading: true,
        gazetteMeta: true,
        alterationBadge: "concurso",
        expandableLotes: false,
      }}
    />
  );
}

export function TableLayer6(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: true,
        gazetteHeading: true,
        gazetteMeta: true,
        alterationBadge: "anuncio",
        expandableLotes: true,
      }}
    />
  );
}

export function TableLayer6Altered(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: true,
        gazetteHeading: true,
        gazetteMeta: true,
        alterationBadge: "concurso",
        expandableLotes: true,
      }}
    />
  );
}

export function TableLayer6Domain(props: TableProps) {
  return (
    <LayeredTable
      {...props}
      layers={{
        lined: true,
        gazetteHeading: true,
        gazetteMeta: true,
        alterationBadge: "concurso",
        domainLabels: true,
        expandableLotes: true,
      }}
    />
  );
}

type ConcursoLayers = {
  readonly changes: boolean;
  readonly twoColumns: boolean;
  readonly lotesTable: boolean;
  readonly showAllToggle: boolean;
  readonly timeline: boolean;
};

function LayeredConcurso({ concurso, layers }: UnitProps & { readonly layers: ConcursoLayers }) {
  const several = concurso.lotes.length > 1;
  const shared = sharedFactsOf(concurso);

  const summary = (
    <>
      <SheetHeading>O concurso</SheetHeading>
      <Facts facts={noticeFactsOf(concurso)} />
      {layers.changes ? <Changes concurso={concurso} /> : null}
    </>
  );

  const work = (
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

  return (
    <>
      <Title concurso={concurso} />
      {layers.timeline ? <Timeline concurso={concurso} byStepCount /> : null}
      {layers.twoColumns ? (
        <div className="grid grid-cols-1 @min-[52rem]:grid-cols-2">
          <div className="@container min-w-0 @min-[52rem]:pr-6">{summary}</div>
          <div className="@container min-w-0 @min-[52rem]:border-l-2 @min-[52rem]:border-line @min-[52rem]:pl-6">
            {work}
          </div>
        </div>
      ) : (
        <>
          {summary}
          {work}
        </>
      )}
      {layers.lotesTable && several ? (
        <LotesComparison concurso={concurso} showToggle={layers.showAllToggle} />
      ) : null}
    </>
  );
}

export function ConcursoLayer1(props: UnitProps) {
  return (
    <LayeredConcurso
      {...props}
      layers={{
        changes: false,
        twoColumns: false,
        lotesTable: false,
        showAllToggle: false,
        timeline: false,
      }}
    />
  );
}

export function ConcursoLayer2(props: UnitProps) {
  return (
    <LayeredConcurso
      {...props}
      layers={{
        changes: true,
        twoColumns: false,
        lotesTable: false,
        showAllToggle: false,
        timeline: false,
      }}
    />
  );
}

export function ConcursoLayer3(props: UnitProps) {
  return (
    <LayeredConcurso
      {...props}
      layers={{
        changes: true,
        twoColumns: true,
        lotesTable: false,
        showAllToggle: false,
        timeline: false,
      }}
    />
  );
}

export function ConcursoLayer4(props: UnitProps) {
  return (
    <LayeredConcurso
      {...props}
      layers={{
        changes: true,
        twoColumns: true,
        lotesTable: true,
        showAllToggle: false,
        timeline: false,
      }}
    />
  );
}

export function ConcursoLayer5(props: UnitProps) {
  return (
    <LayeredConcurso
      {...props}
      layers={{
        changes: true,
        twoColumns: true,
        lotesTable: true,
        showAllToggle: true,
        timeline: false,
      }}
    />
  );
}

export function ConcursoLayer6(props: UnitProps) {
  return (
    <LayeredConcurso
      {...props}
      layers={{
        changes: true,
        twoColumns: true,
        lotesTable: true,
        showAllToggle: true,
        timeline: true,
      }}
    />
  );
}
