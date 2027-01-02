import type { CategoriaId } from "@prumod/shared/categorias";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  estadoLabels,
  formatEuros,
  lisbonDate,
  lisbonDateTime,
  type ConcursoDetail,
  type ConcursoGroup,
} from "../../../shared/modules/discovery/discovery.js";
import {
  INVALID_EXCERPT_MESSAGE,
  isValidExcerpt,
  type CiteInputDto,
} from "../modules/assistant/assistant.js";
import type { CategoriaWriteTarget } from "./categoriaBatch.js";
import { citableSelectionIn, type CitableSelection } from "./citableSelection.js";
import { CommentBox, citationCopy } from "./context/commentBox.js";
import { CommentedMark } from "./context/commentedMark.js";
import { LoteCategoriaCell } from "./loteCategoria.js";
import { LoteNumbers } from "./loteNumbers.js";
import {
  ConcursoPanelViewModel,
  type ConcursoAnuncioRowViewModel,
} from "../viewModels/concursoPanel.viewModel.js";
import {
  groupIdenticalLotes,
  lotesName,
  type LoteDisplayViewModel,
} from "../viewModels/loteDisplay.viewModel.js";

export type SetGroupCategoria = (
  targets: readonly CategoriaWriteTarget[],
  categoria: CategoriaId | null,
) => void;

const citeClass =
  "m-0 cursor-pointer rounded-[7px] border border-accent bg-accent px-3 py-1 text-xs font-medium text-onaccent";

const estadoTone: Record<ConcursoDetail["estado"], string> = {
  aberto: "border-line bg-panel2 text-muted",
  prazoTerminado: "border-danger/40 bg-panel2 text-danger",
  intencaoCancelamento: "border-amber/40 bg-amber-soft text-amber",
  prazoNaoIndicado: "border-amber/40 bg-amber-soft text-amber",
};

const day = 24 * 60 * 60 * 1000;

function interval(from: string, to: string | undefined, end: string) {
  if (to === undefined) return undefined;

  const days = Math.round((Date.parse(to) - Date.parse(from)) / day);

  if (days < 0) return undefined;

  if (days === 0) return "No mesmo dia";

  return `${days === 1 ? "1 dia" : `${days} dias`}${end}`;
}

function execucaoDate(prazos: readonly number[]) {
  if (prazos.length === 0) return "Não indicado";

  if (prazos.length === 1) return `${prazos[0]} dias`;

  return `${Math.min(...prazos)}–${Math.max(...prazos)} dias`;
}

function SheetHeading({ children }: { children: ReactNode }) {
  return <h3 className="m-0 mt-8 border-b-2 border-fg pb-2 text-base font-semibold">{children}</h3>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] border-b border-line @xl:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="border-r border-line py-2.5 pr-3 text-muted">{label}</dt>
      <dd className="m-0 min-w-0 py-2.5 pl-4 font-medium wrap-anywhere">{children}</dd>
    </div>
  );
}

function WarningIcon({ label }: { label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="ml-1 inline-flex h-5 w-[15px] shrink-0 items-center justify-center align-top text-amber"
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M8 2.2 14.5 13.5h-13ZM8 6.5v3M8 11.5v.1" />
      </svg>
    </span>
  );
}

function AvisosList({ avisos }: { avisos: readonly string[] }) {
  if (avisos.length === 0) return <span className="font-normal text-muted">Sem avisos</span>;

  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {avisos.map((aviso) => (
        <li key={aviso} className="text-xs font-medium text-amber">
          ⚠ {aviso}
        </li>
      ))}
    </ul>
  );
}

function Timeline({
  concurso,
  anuncios,
}: {
  concurso: ConcursoDetail;
  anuncios: readonly ConcursoAnuncioRowViewModel[];
}) {
  const ordered = anuncios
    .map((anuncio, index) => ({
      anuncio,
      iso: concurso.anuncios[index]?.publicationDate ?? concurso.publicationDate,
    }))
    .toSorted((one, other) => one.iso.localeCompare(other.iso));

  const deadline = concurso.deadline === null ? null : new Date(concurso.deadline);

  const prazos = [...new Set(concurso.lotes.map((lote) => lote.prazoExecucaoDias))].filter(
    (days): days is number => days !== null,
  );

  const steps = [
    ...ordered.map(({ anuncio, iso }, index) => {
      const next = ordered.at(index + 1);
      const altera = anuncio.tipo === "Alteração";

      return {
        key: anuncio.id,
        title: altera ? "Alteração" : "Publicação",
        date: anuncio.data,
        note: anuncio.motivo,
        anuncio,
        until: next
          ? interval(iso, next.iso, "")
          : interval(iso, deadline === null ? undefined : lisbonDate(deadline), " até à entrega"),
        dashed: false,
        dot: altera ? "border-amber bg-amber" : "border-muted bg-panel",
      };
    }),
    {
      key: "entrega",
      title: "Entrega das propostas",
      date: deadline === null ? "Na plataforma" : lisbonDateTime(deadline),
      note: deadline === null ? "O anúncio remete para a plataforma" : "",
      anuncio: null,
      until: "Início sem data",
      dashed: true,
      dot: "border-accent bg-accent",
    },
    {
      key: "execucao",
      title: "Execução",
      date: execucaoDate(prazos),
      note: "",
      anuncio: null,
      until: undefined,
      dashed: false,
      dot: "border-muted bg-panel",
    },
  ];

  const horizontal = steps.length <= 4;

  return (
    <ol
      aria-label="Cronologia"
      className={`m-0 mt-8 grid list-none p-0 text-sm ${horizontal ? "@2xl:auto-cols-fr @2xl:grid-flow-col" : ""}`}
    >
      {steps.map((step) => (
        <li
          key={step.key}
          className={`group relative flex min-w-0 flex-col pb-6 pl-8 last:pb-0 ${horizontal ? "@2xl:pr-4 @2xl:pb-0 @2xl:pl-0" : ""}`}
        >
          <span
            aria-hidden="true"
            className={`absolute top-3 -bottom-1 left-[7px] border-0 border-l-2 group-last:hidden ${horizontal ? "@2xl:inset-x-0 @2xl:top-[31px] @2xl:bottom-auto @2xl:border-t-2 @2xl:border-l-0" : ""} ${step.dashed ? "border-dashed border-muted" : "border-line"}`}
          />
          <span
            aria-hidden="true"
            className={`absolute top-0.5 left-0 h-4 w-4 rounded-full border-2 ${horizontal ? "@2xl:top-6" : ""} ${step.dot}`}
          />
          <span
            className={`order-last text-xs text-muted not-empty:mt-4 ${horizontal ? "@2xl:order-first @2xl:mt-0! @2xl:h-5 @2xl:whitespace-nowrap" : ""}`}
          >
            {step.until}
          </span>
          <span className={`text-muted ${horizontal ? "@2xl:pt-7" : ""}`}>{step.title}</span>
          <span className="text-base font-semibold tabular-nums">{step.date}</span>
          {step.note ? <span className="text-xs text-muted">{step.note}</span> : null}
          {step.anuncio === null ? null : (
            <span className="mt-1 wrap-anywhere">
              {step.anuncio.link === null ? (
                <span className="text-xs text-muted">
                  Anúncio {step.anuncio.numero} · {step.anuncio.ligacao}
                </span>
              ) : (
                <a href={step.anuncio.link} target="_blank" rel="noopener noreferrer">
                  Abrir anúncio {step.anuncio.numero}
                </a>
              )}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function CollapsedChanges({ anuncios }: { anuncios: readonly ConcursoAnuncioRowViewModel[] }) {
  const described = anuncios.filter((anuncio) => anuncio.descricao !== "");

  if (described.length === 0) return null;

  return (
    <Collapsible className="mt-6 rounded-lg border border-line">
      <CollapsibleTrigger className="m-0 flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border-0 bg-panel2 px-3 py-2 text-left text-sm font-semibold text-fg">
        <span>O que foi alterado</span>
        <span className="text-xs font-normal text-muted">
          {described.length === 1 ? "1 alteração" : `${described.length} alterações`}
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel className="px-3">
        {described.map((anuncio) => (
          <div key={anuncio.id} className="border-b border-line py-2.5 text-sm last:border-b-0">
            <p className="m-0 text-muted">
              {anuncio.data} · Anúncio {anuncio.numero}
            </p>
            {anuncio.motivo ? <p className="m-0 font-semibold">{anuncio.motivo}</p> : null}
            <p
              className="m-0 mt-1 text-sm leading-relaxed wrap-anywhere"
              data-citable="descricaoAlteracoes"
              data-anuncio-id={anuncio.id}
            >
              {anuncio.descricao}
            </p>
          </div>
        ))}
      </CollapsiblePanel>
    </Collapsible>
  );
}

type Props = {
  concurso: ConcursoDetail;
  group: ConcursoGroup | undefined;
  onBack: () => void;
  onSetCategoria?: SetGroupCategoria;
  onCite?: (input: CiteInputDto) => Promise<void>;
  commentedLoteIds: ReadonlySet<string>;
};

export function ConcursoScreen({
  concurso,
  group,
  onBack,
  onSetCategoria,
  onCite,
  commentedLoteIds,
}: Props) {
  const panel = ConcursoPanelViewModel.fromDomain(concurso);
  const lotes = panel.lotes;
  const rows = groupIdenticalLotes(lotes);
  const several = lotes.length > 1;
  const hasWarnings = lotes.some((lote) => lote.avisos.length > 0);

  const [showAll, setShowAll] = useState(false);
  const root = useRef<HTMLElement | null>(null);
  const [selected, setSelected] = useState<CitableSelection | null>(null);
  const [citing, setCiting] = useState<CitableSelection | null>(null);

  useEffect(() => {
    function update() {
      if (root.current !== null)
        setSelected(citableSelectionIn(root.current, window.getSelection()));
    }

    document.addEventListener("selectionchange", update);

    return () => document.removeEventListener("selectionchange", update);
  }, []);

  async function saveCitation(citation: CitableSelection, note: string) {
    await onCite?.({
      concursoId: citation.concursoId,
      field: citation.field,
      excerpt: citation.excerpt,
      note,
      loteId: citation.loteId,
      anuncioId: citation.anuncioId,
    });

    setCiting(null);
  }

  const total =
    group?.facts.totalCents ??
    (group === undefined && concurso.lotes.every((lote) => lote.valorCents !== null)
      ? concurso.lotes.reduce((sum, lote) => sum + (lote.valorCents ?? 0), 0)
      : null);

  const value = (text: string | null) =>
    text ?? <span className="font-normal text-muted">Não indicado</span>;

  const categoria = (row: readonly LoteDisplayViewModel[]) => (
    <LoteCategoriaCell
      categoria={row[0]!.categoria}
      targetLabel={row.length > 1 ? lotesName(row) : undefined}
      onSet={
        onSetCategoria === undefined
          ? undefined
          : (_, next) =>
              onSetCategoria(
                row.map((lote) => ({ id: lote.id, numero: lote.numero })),
                next,
              )
      }
    />
  );

  const obra = (lote: LoteDisplayViewModel) => (
    <span data-citable="obra" data-lote-id={lote.id}>
      {lote.obra}
    </span>
  );

  const fields: {
    label: string;
    numeric?: boolean;
    always?: boolean;
    key: (lote: LoteDisplayViewModel) => string;
    render: (row: readonly LoteDisplayViewModel[]) => ReactNode;
  }[] = [
    { label: "Obra", always: true, key: (lote) => lote.obra, render: ([lote]) => obra(lote!) },
    {
      label: "Valor",
      numeric: true,
      key: (lote) => lote.valor ?? "",
      render: ([lote]) => value(lote!.valor),
    },
    {
      label: "Execução",
      numeric: true,
      key: (lote) => lote.execucao ?? "",
      render: ([lote]) => value(lote!.execucao),
    },
    {
      label: "Local",
      key: (lote) => lote.localCompleto || lote.local || "",
      render: ([lote]) => lote!.localCompleto || lote!.local,
    },
    {
      label: "Categoria",
      always: true,
      key: (lote) => `${lote.categoria.nome}\0${lote.categoria.origem}`,
      render: categoria,
    },
    {
      label: "Distância",
      numeric: true,
      always: true,
      key: (lote) => lote.distancia,
      render: ([lote]) => lote!.distancia,
    },
    ...(hasWarnings
      ? [
          {
            label: "Avisos",
            always: true,
            key: (lote: LoteDisplayViewModel) => lote.avisos.join(" · "),
            render: ([lote]: readonly LoteDisplayViewModel[]) => (
              <AvisosList avisos={lote!.avisos} />
            ),
          },
        ]
      : []),
  ];

  const varies = (key: (lote: LoteDisplayViewModel) => string) => new Set(lotes.map(key)).size > 1;
  const hasMatchingOptionalFields = fields.some((field) => !field.always && !varies(field.key));
  const shown = fields.filter((field) => showAll || field.always || varies(field.key));
  const td = "border-r border-b border-line px-2 py-2.5 align-top last:border-r-0";

  const commented = (row: readonly LoteDisplayViewModel[]) =>
    row.some((lote) => commentedLoteIds.has(lote.id)) ? <CommentedMark /> : null;

  return (
    <>
      <button
        type="button"
        className="m-0 mb-3 cursor-pointer border-0 bg-transparent p-0 text-sm font-medium text-accent hover:underline"
        onClick={onBack}
      >
        ← Voltar à lista
      </button>
      <section
        ref={root}
        data-concurso-id={concurso.id}
        aria-labelledby="consulta-title"
        className="@container mb-4 rounded-lg border border-line bg-panel p-5 sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2
              id="consulta-title"
              data-citable="titulo"
              className="m-0 max-w-[46rem] min-w-0 text-xl leading-snug font-semibold wrap-anywhere"
            >
              {concurso.titulo}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-xs font-medium ${estadoTone[concurso.estado]}`}
              >
                {estadoLabels[concurso.estado]}
              </span>
              {panel.alterado ? (
                <span className="inline-flex items-center rounded-[4px] border border-amber/40 bg-amber-soft px-2 py-0.5 text-xs font-medium text-amber">
                  Alterado
                </span>
              ) : null}
              {hasWarnings ? (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-amber/40 bg-amber-soft px-2 py-0.5 text-xs font-medium text-amber">
                  ⚠ Com avisos
                </span>
              ) : null}
            </div>
          </div>
          {onCite === undefined || selected === null || citing !== null ? null : (
            <button
              type="button"
              className={`${citeClass} sticky top-2`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setCiting(selected)}
            >
              Citar excerto
            </button>
          )}
        </div>
        {!several && lotes[0] !== undefined && lotes[0].obra !== concurso.titulo ? (
          <p className="m-0 mt-3 max-w-[46rem] text-base leading-relaxed wrap-anywhere">
            {lotes[0].obra}
          </p>
        ) : null}

        <Timeline concurso={concurso} anuncios={panel.anuncios} />
        <CollapsedChanges anuncios={panel.anuncios} />

        <SheetHeading>Concurso</SheetHeading>
        <dl className="m-0 text-sm">
          {panel.facts.map((fact) => (
            <Fact key={fact.label} label={fact.label}>
              <span data-citable={fact.citable ?? undefined}>{fact.value}</span>
            </Fact>
          ))}
          {several || (group?.facts.count ?? 1) > 1 ? (
            <Fact label={group === undefined ? "Valor dos lotes no raio" : "Valor total"}>
              {total === null ? "Indeterminado" : formatEuros(total)}
              {group !== undefined && group.facts.count > lotes.length ? (
                <span className="text-xs font-normal text-muted"> · {group.facts.count} lotes</span>
              ) : null}
            </Fact>
          ) : null}
        </dl>

        {several ? (
          <>
            <SheetHeading>
              <span className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
                Lotes dentro do raio
                {hasMatchingOptionalFields ? (
                  <label className="m-0 flex cursor-pointer items-center gap-2 text-sm font-normal">
                    <Switch
                      checked={showAll}
                      onCheckedChange={setShowAll}
                      className="m-0 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-muted bg-panel2 p-0.5 data-checked:border-accent data-checked:bg-accent"
                    >
                      <SwitchThumb className="block h-3.5 w-3.5 rounded-full bg-muted transition-transform data-checked:bg-onaccent" />
                    </Switch>
                    Mostrar tudo
                  </label>
                ) : null}
              </span>
            </SheetHeading>
            <div role="region" aria-label="Tabela de lotes" className="overflow-x-auto">
              <table aria-label="Lotes" className="w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className="border-r border-b border-line bg-panel2 px-2 py-2 text-left text-xs font-semibold whitespace-nowrap text-muted"
                    >
                      Lote
                    </th>
                    {shown.map((field) => (
                      <th
                        key={field.label}
                        scope="col"
                        className={`border-r border-b border-line bg-panel2 px-2 py-2 text-xs font-semibold whitespace-nowrap text-muted last:border-r-0 ${field.numeric ? "text-right" : "text-left"}`}
                      >
                        {field.label}
                        {varies(field.key) ? null : (
                          <span className="block font-normal">igual</span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row[0]!.id}>
                      <th scope="row" className={`min-w-[7.5rem] font-normal ${td}`}>
                        <span className="font-semibold whitespace-nowrap tabular-nums">
                          <LoteNumbers lotes={row} />
                          {commented(row)}
                          {row[0]!.avisos.length > 0 ? (
                            <WarningIcon label={row[0]!.avisos.join("; ")} />
                          ) : null}
                          {row.length > 1 ? (
                            <span className="block text-xs font-normal whitespace-normal text-muted">
                              Iguais nos dados do anúncio
                            </span>
                          ) : null}
                        </span>
                      </th>
                      {shown.map((field) => (
                        <td
                          key={field.label}
                          className={`tabular-nums ${field.label === "Obra" ? "min-w-36 font-semibold" : ""} ${field.label === "Local" ? "min-w-24" : ""} ${field.label === "Categoria" ? "min-w-32 [&>div]:min-w-0" : ""} ${field.numeric ? "text-right whitespace-nowrap" : ""} ${td}`}
                        >
                          {field.render(row)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : rows[0] !== undefined ? (
          <>
            <SheetHeading>
              <span className="flex flex-wrap items-center gap-2">
                <span>Obra</span>
                <LoteNumbers lotes={rows[0]} />
                {commented(rows[0])}
              </span>
            </SheetHeading>
            <dl className="m-0 text-sm">
              {fields.flatMap((field) =>
                field.label !== "Avisos" || rows[0]![0]!.avisos.length > 0
                  ? [
                      <Fact key={field.label} label={field.label}>
                        {field.render(rows[0]!)}
                      </Fact>,
                    ]
                  : [],
              )}
            </dl>
          </>
        ) : null}

        {citing === null ? null : (
          <CommentBox
            title="Citar excerto"
            fieldLabel="Nota da citação"
            about={[`«${citing.excerpt}» · ${citing.label}`]}
            copy={citationCopy}
            blockedReason={isValidExcerpt(citing.excerpt) ? undefined : INVALID_EXCERPT_MESSAGE}
            initialText=""
            onSave={(note) => saveCitation(citing, note)}
            onCancel={() => setCiting(null)}
          />
        )}
      </section>
    </>
  );
}
