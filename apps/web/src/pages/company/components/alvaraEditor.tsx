import { categorias, subcategorias } from "@prumod/shared/categorias";
import type { AlvaraEntry } from "../../../shared/modules/company/company.js";

type Props = {
  readonly value: readonly AlvaraEntry[];
  readonly onChange: (next: AlvaraEntry[]) => void;
};

const classes = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export function AlvaraEditor({ value, onChange }: Props) {
  const bySubcategoria = new Map(value.map((entry) => [entry.subcategoria, entry.classe]));

  function setClasse(subcategoria: AlvaraEntry["subcategoria"], rawClasse: string) {
    const next = new Map(bySubcategoria);

    if (rawClasse === "") next.delete(subcategoria);
    else next.set(subcategoria, Number(rawClasse));

    const ordered: AlvaraEntry[] = [];

    for (const item of subcategorias) {
      const classe = next.get(item.id);

      if (classe !== undefined) ordered.push({ subcategoria: item.id, classe });
    }

    onChange(ordered);
  }

  return (
    <fieldset className="mt-5 rounded-lg border border-line bg-panel p-4">
      <legend className="px-1 text-sm font-semibold">Alvará (Anexo I — Lei n.º 41/2015)</legend>
      <p className="mt-1 mb-4 text-xs text-muted">
        Selecione a classe (1 a 9) para cada subcategoria que a empresa detém.{" "}
        <span className="font-mono font-medium text-fg">
          {value.length === 0
            ? "Sem subcategorias selecionadas."
            : `${value.length} ${value.length === 1 ? "subcategoria selecionada" : "subcategorias selecionadas"}.`}
        </span>
      </p>

      <div className="grid gap-4">
        {categorias.map((categoria) => {
          const items = subcategorias.filter((item) => item.categoria === categoria.id);
          const selectedCount = items.filter((item) => bySubcategoria.has(item.id)).length;

          return (
            <section
              key={categoria.id}
              aria-labelledby={`alvara-cat-${categoria.id}`}
              className="overflow-hidden rounded-md border border-line"
            >
              <div className="flex items-center justify-between gap-2 border-b border-line bg-panel2 px-3 py-2">
                <h3 id={`alvara-cat-${categoria.id}`} className="m-0 text-xs font-semibold">
                  {categoria.id}.ª categoria — {categoria.name}
                </h3>
                <span className="font-mono text-xs text-muted">
                  {selectedCount}/{items.length}
                </span>
              </div>

              <div className="grid gap-px bg-line sm:grid-cols-2">
                {items.map((item) => {
                  const selected = bySubcategoria.get(item.id);

                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-3 px-3 py-1.5 ${
                        selected !== undefined ? "bg-accent-soft" : "bg-panel"
                      }`}
                    >
                      <label
                        htmlFor={`alvara-${item.id}`}
                        className="m-0 flex min-w-0 items-baseline gap-2 font-normal"
                      >
                        <span className="shrink-0 font-mono text-xs font-semibold text-muted">
                          {item.id}
                        </span>
                        <span className="truncate text-xs" title={item.name}>
                          {item.name}
                        </span>
                      </label>
                      <select
                        id={`alvara-${item.id}`}
                        aria-label={`Classe da subcategoria ${item.id}`}
                        value={selected === undefined ? "" : String(selected)}
                        onChange={(event) => setClasse(item.id, event.target.value)}
                        className="shrink-0 rounded border border-line bg-panel px-2 py-1 font-mono text-xs text-fg"
                      >
                        <option value="">—</option>
                        {classes.map((classe) => (
                          <option key={classe} value={String(classe)}>
                            Classe {classe}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </fieldset>
  );
}
