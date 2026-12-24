import { Button } from "@ui-sdk/react/button";
import { useEffect, useRef, useState } from "react";
import {
  INVALID_EXCERPT_MESSAGE,
  isValidExcerpt,
  type CiteInputDto,
} from "../modules/assistant/assistant.js";
import type { ConcursoPanelViewModel } from "../viewModels/concursoPanel.viewModel.js";
import { citableSelectionIn, type CitableSelection } from "./citableSelection.js";
import { CommentBox, citationCopy } from "./context/commentBox.js";
import { LoteCategoriaCell } from "./loteCategoria.js";
import type { SetCategoria } from "./loteCategoria.js";

const anuncioColumns = ["Tipo", "Número", "Publicação", "Motivo", "Ligação"] as const;

const loteColumns = [
  "Lote",
  "Obra",
  "Categoria",
  "Valor anunciado",
  "Prazo de execução",
  "Distrito",
  "Concelho",
  "Freguesia",
  "Distância",
] as const;

const citeClass =
  "m-0 cursor-pointer rounded-[7px] border border-accent bg-accent px-3 py-1 text-xs font-medium text-onaccent";

/**
 * The consulta of one concurso: its facts once, its anúncios with their Diário da República links,
 * and one row per lote inside the radius (PRD stories 21 and 22). Its fields that a citation can
 * take an excerpt from are marked, and a selection inside one of them offers «Citar excerto»
 * (PRD story 31).
 */
export function ConcursoConsultaView({
  panel,
  onClose,
  onSetCategoria,
  onCite,
}: {
  panel: ConcursoPanelViewModel;
  onClose: () => void;
  /** Absent on a read-only stage: the categoria is shown and cannot be changed. */
  onSetCategoria?: SetCategoria;
  /**
   * Keeps the excerpt as a citation with the note; rejects with the reason to show. Absent on a
   * read-only stage, which keeps no citation: then there is no «Citar excerto».
   */
  onCite?: (input: CiteInputDto) => Promise<void>;
}) {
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
    const input: CiteInputDto = {
      concursoId: citation.concursoId,
      field: citation.field,
      excerpt: citation.excerpt,
      note,
      loteId: citation.loteId,
      anuncioId: citation.anuncioId,
    };

    await onCite?.(input);
    setCiting(null);
  }

  return (
    <section
      ref={root}
      data-concurso-id={panel.id}
      data-size-name={`consulta-${panel.id}`}
      aria-labelledby="consulta-title"
      className="mb-4 rounded-lg border border-line bg-panel p-4"
    >
      <div
        data-size-name={`consulta-${panel.id}-head`}
        className="mb-3 flex flex-wrap items-start justify-between gap-3"
      >
        <div className="min-w-0">
          <h2 id="consulta-title" data-citable="titulo" className="m-0 text-base font-semibold">
            {panel.titulo}
          </h2>
          {panel.alterado ? <span className="text-xs text-amber">Alterado</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onCite === undefined || selected === null || citing !== null ? null : (
            <button
              type="button"
              className={citeClass}
              // The button keeps the text selection, so the excerpt is still selected when it is clicked.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setCiting(selected)}
            >
              Citar excerto
            </button>
          )}
          <Button onClick={onClose}>Fechar consulta</Button>
        </div>
      </div>

      <dl
        data-size-name={`consulta-${panel.id}-facts`}
        className="m-0 mb-4 grid gap-x-8 gap-y-2 sm:grid-cols-3"
      >
        {panel.facts.map((fact) => (
          <div key={fact.label} className="min-w-0">
            <dt className="text-xs text-muted">{fact.label}</dt>
            <dd className="m-0 font-semibold" data-citable={fact.citable ?? undefined}>
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>

      <h3 className="mb-2 text-sm font-semibold">Anúncios</h3>
      <div data-size-name={`consulta-${panel.id}-anuncios`} className="mb-4 overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr>
              {anuncioColumns.map((column) => (
                <th key={column} scope="col" className="text-xs text-muted whitespace-nowrap">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {panel.anuncios.map((anuncio, index) => (
              <tr key={`${index}:${anuncio.data}:${anuncio.numero}`} data-anuncio-row>
                <td className="whitespace-nowrap">{anuncio.tipo}</td>
                <td className="whitespace-nowrap tabular-nums">{anuncio.numero}</td>
                <td className="tabular-nums whitespace-nowrap">{anuncio.data}</td>
                <td>
                  {anuncio.motivo}
                  {anuncio.descricao === "" ? null : (
                    <span
                      className="block text-xs text-muted"
                      data-citable="descricaoAlteracoes"
                      data-anuncio-id={anuncio.id}
                    >
                      {anuncio.descricao}
                    </span>
                  )}
                </td>
                <td>
                  {anuncio.link === null ? (
                    anuncio.ligacao
                  ) : (
                    <a href={anuncio.link} target="_blank" rel="noopener noreferrer">
                      {anuncio.ligacao}
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="mb-2 text-sm font-semibold">Lotes dentro do raio</h3>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr>
              {loteColumns.map((column) => (
                <th key={column} scope="col" className="text-xs text-muted whitespace-nowrap">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {panel.lotes.map((lote) => (
              <tr key={lote.numero}>
                <td className="tabular-nums">{lote.numero}</td>
                <td className="min-w-[14rem]">
                  <span data-citable="obra" data-lote-id={lote.id}>
                    {lote.obra}
                  </span>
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
                <td className="whitespace-nowrap tabular-nums">{lote.prazoExecucao}</td>
                <td className="whitespace-nowrap">{lote.distrito}</td>
                <td className="whitespace-nowrap">{lote.concelho}</td>
                <td className="min-w-[10rem]">{lote.freguesia}</td>
                <td className="whitespace-nowrap tabular-nums">{lote.distancia}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {citing === null ? null : (
        <CommentBox
          title="Citar excerto"
          fieldLabel="Nota da citação"
          about={[`«${citing.excerpt}» · ${citing.label}`]}
          copy={citationCopy}
          // An excerpt above 1 000 characters cannot be saved: the box says so and keeps «Guardar» off.
          blockedReason={isValidExcerpt(citing.excerpt) ? undefined : INVALID_EXCERPT_MESSAGE}
          initialText=""
          onSave={(note) => saveCitation(citing, note)}
          onCancel={() => setCiting(null)}
        />
      )}
    </section>
  );
}
