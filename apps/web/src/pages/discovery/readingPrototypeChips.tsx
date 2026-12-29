import type { ReactNode } from "react";

export function LoteNumbers({ numbers }: { numbers: readonly string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {numbers.map((number) => (
        <span
          key={number}
          className="min-w-6 rounded border border-line bg-panel px-1 text-center font-semibold text-fg tabular-nums"
        >
          {number}
        </span>
      ))}
    </span>
  );
}

export function LoteLabel({ numbers, mark }: { numbers: readonly string[]; mark?: ReactNode }) {
  return (
    <span className="flex flex-wrap items-baseline gap-1.5 text-xs">
      <span className="whitespace-nowrap text-muted">
        {numbers.length > 1 ? "Lotes" : "Lote"}
        {mark}
      </span>
      <LoteNumbers numbers={numbers} />
    </span>
  );
}
