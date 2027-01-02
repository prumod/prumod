import { lotesName } from "../viewModels/loteDisplay.viewModel.js";

type NumberedLote = {
  readonly id: string;
  readonly numero: number;
};

export function LoteNumbers({ lotes }: { lotes: readonly NumberedLote[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1 align-middle">
      <span className="sr-only">{lotesName(lotes)}</span>
      <span aria-hidden="true">{lotes.length === 1 ? "Lote" : "Lotes"}</span>
      {lotes.map((lote) => (
        <span
          key={lote.id}
          aria-hidden="true"
          className="inline-flex min-w-5 items-center justify-center rounded-[4px] border border-accent/40 bg-accent-soft px-1 py-px text-xs leading-tight font-semibold tabular-nums text-accent"
        >
          {lote.numero}
        </span>
      ))}
    </span>
  );
}
