import { Toolbar, ToolbarButton } from "@ui-sdk/react/toolbar";

const barButton =
  "m-0 rounded-[7px] border border-line bg-panel px-2 py-0.5 text-xs text-fg hover:border-accent data-disabled:cursor-not-allowed data-disabled:opacity-45";

function selectedCount(count: number) {
  return count === 1 ? "1 lote selecionado" : `${count} lotes selecionados`;
}

// The actions on the selected lotes, shown while there is a selection (PRD story 26). «Abrir» acts
// on exactly one lote, «Comparar» on 2 to 4 and «Comentar» on one or more; a read-only stage, which
// keeps no comment, gives no `onComment` and shows no «Comentar».
export function SelectionBar({
  count,
  onOpen,
  onCompare,
  onComment,
  onClear,
}: {
  count: number;
  onOpen: () => void;
  onCompare: () => void;
  onComment?: () => void;
  onClear: () => void;
}) {
  return (
    <Toolbar
      aria-label="Seleção de lotes"
      className="sticky top-0 z-10 mb-2 flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-line bg-panel2 py-1 pr-2 pl-3 text-xs"
    >
      <span className="font-semibold text-fg" aria-live="polite">
        {selectedCount(count)}
      </span>
      <span className="flex-1" />
      <ToolbarButton className={barButton} disabled={count !== 1} onClick={onOpen}>
        Abrir
      </ToolbarButton>
      <ToolbarButton className={barButton} disabled={count < 2 || count > 4} onClick={onCompare}>
        Comparar
      </ToolbarButton>
      {onComment === undefined ? null : (
        <ToolbarButton className={barButton} onClick={onComment}>
          Comentar
        </ToolbarButton>
      )}
      <ToolbarButton className={barButton} onClick={onClear}>
        Limpar seleção
      </ToolbarButton>
    </Toolbar>
  );
}
