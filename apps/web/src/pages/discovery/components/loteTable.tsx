import { Button } from "@ui-sdk/react/button";
import type {
  LoteTableViewModel,
  RecolhaNoticeViewModel,
} from "../viewModels/loteTable.viewModel.js";
import { LoteCategoriaCell } from "./loteCategoria.js";
import type { SetCategoria } from "./loteCategoria.js";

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

// One table: each concurso is a group with its estado and prazo de entrega, then its lotes. The
// group's «Consultar» button opens the concurso in the consulta.
export function LoteTableView({
  table,
  onOpen,
  onSetCategoria,
}: {
  table: LoteTableViewModel;
  onOpen: (concursoId: string) => void;
  onSetCategoria: SetCategoria;
}) {
  return (
    <>
      {table.recolha === null ? null : <RecolhaNoticeView notice={table.recolha} />}
      {table.empty === null ? null : <p>{table.empty}</p>}
      {table.groups.length === 0 ? null : (
        <div className="overflow-x-auto">
          <table className="min-w-full rounded-lg border border-line bg-panel text-sm">
            <thead>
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
            </thead>
            {table.groups.map((group) => (
              <tbody key={group.concursoId} aria-label={group.titulo}>
                <tr className="bg-panel2">
                  <th scope="rowgroup" colSpan={columns.length}>
                    <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <span className="font-semibold">{group.titulo}</span>
                      <span className="flex flex-wrap items-center gap-x-4 text-xs text-muted">
                        <span>{group.estado}</span>
                        <span>{group.prazo}</span>
                        <Button
                          aria-label={`Consultar o concurso «${group.titulo}»`}
                          onClick={() => onOpen(group.concursoId)}
                        >
                          Consultar
                        </Button>
                      </span>
                    </span>
                  </th>
                </tr>
                {group.lotes.map((lote) => (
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
                    <td className="whitespace-nowrap">{lote.distrito}</td>
                    <td className="whitespace-nowrap">{lote.concelho}</td>
                    <td>{lote.freguesia}</td>
                    <td className="whitespace-nowrap tabular-nums">{lote.distancia}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </>
  );
}
