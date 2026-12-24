import { Button } from "@ui-sdk/react/button";
import type { ComparisonViewModel } from "../viewModels/comparison.viewModel.js";

/** The name under which the panel's height is remembered: another comparison has another height. */
export function comparisonSizeName(loteIds: readonly string[]) {
  return `comparison-${loteIds.join("-")}`;
}

/**
 * The comparison of 2 to 4 lotes, side by side: one column per lote and one row per field (PRD
 * story 23). It sits above the table and closes with «Fechar». Only its placeholder gives `rowHeight`:
 * the CSS height of the row with that size name.
 */
export function ComparisonPanel({
  panel,
  onClose,
  rowHeight,
}: {
  panel: ComparisonViewModel;
  onClose: () => void;
  rowHeight?: (sizeName: string) => string;
}) {
  const sizeName = comparisonSizeName(panel.columns.map((column) => column.id));

  const rowSize = (index: number) => {
    const name = `${sizeName}-row-${index}`;

    return { "data-size-name": name, style: { height: rowHeight?.(name) } };
  };

  return (
    <section
      aria-label="Comparação"
      data-size-name={sizeName}
      className="mb-4 rounded-lg border border-line bg-panel p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-base font-semibold">Comparação de {panel.columns.length} lotes</h2>
        <Button onClick={onClose}>Fechar</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr {...rowSize(0)}>
              <th scope="col" className="sr-only">
                Campo
              </th>
              {panel.columns.map((column) => (
                <th key={column.id} scope="col" className="min-w-[8.5rem] text-left align-top">
                  <span className="block font-semibold">{column.titulo}</span>
                  <span className="block text-xs font-normal text-muted">Lote {column.numero}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {panel.rows.map((row, index) => (
              <tr key={row.label} {...rowSize(index + 1)}>
                <th
                  scope="row"
                  className="pr-4 text-left text-xs font-normal whitespace-nowrap text-muted"
                >
                  {row.label}
                </th>
                {row.cells.map((cell, column) => (
                  <td key={panel.columns[column]?.id ?? column} className="py-1 pr-4 align-top">
                    {cell.text}
                    {cell.warning === null ? null : (
                      <span className="block text-xs text-amber">⚠ {cell.warning}</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
