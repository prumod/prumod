import { Button } from "@ui-sdk/react/button";
import type { ConcursoPanelViewModel } from "../viewModels/concursoPanel.viewModel.js";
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

/**
 * The consulta of one concurso: its facts once, its anúncios with their Diário da República links,
 * and one row per lote inside the radius (PRD stories 21 and 22).
 */
export function ConcursoConsultaView({
  panel,
  onClose,
  onSetCategoria,
}: {
  panel: ConcursoPanelViewModel;
  onClose: () => void;
  onSetCategoria: SetCategoria;
}) {
  return (
    <section
      aria-labelledby="consulta-title"
      className="mb-4 rounded-lg border border-line bg-panel p-4"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="consulta-title" className="m-0 text-base font-semibold">
            {panel.titulo}
          </h2>
          {panel.alterado ? <span className="text-xs text-amber">Alterado</span> : null}
        </div>
        <Button onClick={onClose}>Fechar consulta</Button>
      </div>

      <dl className="m-0 mb-4 grid gap-x-8 gap-y-2 sm:grid-cols-3">
        {panel.facts.map((fact) => (
          <div key={fact.label} className="min-w-0">
            <dt className="text-xs text-muted">{fact.label}</dt>
            <dd className="m-0 font-semibold">{fact.value}</dd>
          </div>
        ))}
      </dl>

      <h3 className="mb-2 text-sm font-semibold">Anúncios</h3>
      <div className="mb-4 overflow-x-auto">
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
              <tr key={`${index}:${anuncio.data}:${anuncio.numero}`}>
                <td className="whitespace-nowrap">{anuncio.tipo}</td>
                <td className="whitespace-nowrap tabular-nums">{anuncio.numero}</td>
                <td className="tabular-nums whitespace-nowrap">{anuncio.data}</td>
                <td>
                  {anuncio.motivo}
                  {anuncio.descricao === "" ? null : (
                    <span className="block text-xs text-muted">{anuncio.descricao}</span>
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
    </section>
  );
}
