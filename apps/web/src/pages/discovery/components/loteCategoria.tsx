import { categorias } from "@prumod/shared/categorias";
import type { CategoriaId } from "@prumod/shared/categorias";
import { useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { categoriaFilterLabel } from "../../../shared/modules/discovery/discovery.js";
import type { LoteCategoriaViewModel } from "../viewModels/loteCategoria.viewModel.js";

export type SetCategoria = (loteId: string, categoria: CategoriaId | null) => void;

function CategoriaButton({
  label,
  expanded,
  onClick,
  children,
}: {
  label?: string;
  expanded?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={expanded}
      className="mt-0 cursor-pointer rounded-[7px] border border-line bg-panel2 px-[7px] py-0.5 text-xs text-fg hover:border-accent disabled:cursor-not-allowed disabled:opacity-45"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function keepButtonClicks(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest("button") !== null)
    event.stopPropagation();
}

export function LoteCategoriaCell({
  categoria,
  targetLabel,
  onSet,
}: {
  categoria: LoteCategoriaViewModel;
  targetLabel?: string;
  onSet?: SetCategoria;
}) {
  const [editing, setEditing] = useState(false);

  const editButtonLabel =
    targetLabel === undefined
      ? `Alterar a categoria do lote ${categoria.numero}`
      : `Alterar a categoria de ${targetLabel}`;

  const optionsListLabel =
    targetLabel === undefined
      ? `Categorias do anexo I para o lote ${categoria.numero}`
      : `Categorias do anexo I para ${targetLabel}`;

  const resetButtonLabel =
    targetLabel === undefined ? undefined : `Repor categoria do CPV de ${targetLabel}`;

  if (onSet === undefined)
    return (
      <div className="flex min-w-[15rem] flex-col items-start gap-1">
        <span>{categoria.nome}</span>
        <span className="text-xs text-muted">{categoria.origem}</span>
      </div>
    );

  return (
    <div
      className="flex min-w-[15rem] flex-col items-start gap-1"
      onClick={keepButtonClicks}
      onDoubleClick={keepButtonClicks}
    >
      <span>{categoria.nome}</span>
      <span className="text-xs text-muted">{categoria.origem}</span>
      <span className="flex flex-wrap gap-1.5">
        <CategoriaButton
          label={editButtonLabel}
          expanded={editing}
          onClick={() => setEditing((open) => !open)}
        >
          Alterar
        </CategoriaButton>
        {categoria.repor ? (
          <CategoriaButton label={resetButtonLabel} onClick={() => onSet(categoria.loteId, null)}>
            Repor categoria do CPV
          </CategoriaButton>
        ) : null}
      </span>
      {editing ? (
        <ul
          aria-label={optionsListLabel}
          className="m-0 flex list-none flex-col items-start gap-1 p-0"
        >
          {categorias.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                className="mt-0 cursor-pointer rounded-[6px] border border-line bg-panel2 px-2.5 py-1 text-left text-xs text-muted hover:border-accent"
                onClick={() => {
                  setEditing(false);
                  onSet(categoria.loteId, option.id);
                }}
              >
                {categoriaFilterLabel(option.id)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
