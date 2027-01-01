import { Toolbar, ToolbarButton } from "@ui-sdk/react/toolbar";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CommentedMark } from "./context/commentedMark.js";
import { PlacesMap } from "./placesMap/placesMap.js";
import { PlacesMapViewModel } from "../viewModels/placesMap.viewModel.js";
import { leafCountOf, pathTo, placeLabelOf } from "../../../shared/modules/discovery/discovery.js";
import type { PlaceNode } from "../../../shared/modules/discovery/discovery.js";

export type PlacesFilterProps = {
  tree: PlaceNode;
  company: {
    readonly label: string;
    readonly location: { readonly latitude: number; readonly longitude: number };
    readonly radiusKm: number;
  };
  applied: readonly string[];
  selection: readonly string[];
  commented: ReadonlySet<string>;
  onToggle: (placeId: string) => void;
  onApply: () => void;
  onComment?: () => void;
  onRemove: () => void;
};

const placeBarButton =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel2 px-[7px] py-0.5 text-xs text-fg hover:border-accent disabled:cursor-not-allowed disabled:text-muted";

const formatLotes = (count: number) => `${count} ${count === 1 ? "lote" : "lotes"}`;

function countTextOf(node: PlaceNode) {
  const lotes = node.lotes === 0 ? "sem lotes" : formatLotes(node.lotes);

  if (node.kind !== "concelho") return lotes;

  const { withLotes, leaves } = leafCountOf(node);

  return `${lotes} · ${withLotes} de ${leaves} locais com lotes`;
}

function PlaceRows(props: {
  node: PlaceNode;
  parent?: PlaceNode;
  selectedIds: ReadonlySet<string>;
  ancestorChecked: boolean;
  isRoot: boolean;
  commented: ReadonlySet<string>;
  onToggle: (placeId: string) => void;
}) {
  const { node, parent, selectedIds, ancestorChecked, isRoot, commented, onToggle } = props;
  const checked = isRoot ? selectedIds.has(node.id) : ancestorChecked || selectedIds.has(node.id);
  const childAncestorChecked = isRoot ? false : checked;

  const shown = node.children.filter(
    (child) => child.lotes > 0 || childAncestorChecked || selectedIds.has(child.id),
  );

  return (
    <li>
      <div data-place-id={node.id} className="flex items-center gap-2 py-0.5">
        <input
          type="checkbox"
          aria-label={placeLabelOf(node, parent)}
          className="m-0 w-auto p-0 accent-accent"
          checked={checked}
          onChange={() => onToggle(node.id)}
        />
        <span>
          {node.name}
          {commented.has(node.id) ? <CommentedMark /> : null}
        </span>
        <span className="ml-auto text-xs whitespace-nowrap tabular-nums">{countTextOf(node)}</span>
      </div>
      {shown.length > 0 && (
        <ul className="mt-0.5 ml-3 grid list-none gap-0.5 border-l border-line pl-2 text-xs">
          {shown.map((child) => (
            <PlaceRows
              key={child.id}
              node={child}
              parent={node}
              selectedIds={selectedIds}
              ancestorChecked={childAncestorChecked}
              isRoot={false}
              commented={commented}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export const PlacesFilter = memo(function PlacesFilter(props: PlacesFilterProps) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    const onPointerDown = (event: PointerEvent) => {
      const inside = event.target instanceof Node && container.current?.contains(event.target);

      if (!inside) setOpen(false);
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const { tree, company, applied, selection, commented, onToggle, onApply, onComment, onRemove } =
    props;

  const selectedIds = useMemo(() => new Set(selection), [selection]);

  const mapViewModel = useMemo(
    () =>
      open
        ? PlacesMapViewModel.fromDomain({
            tree,
            location: company.location,
            radiusKm: company.radiusKm,
            selection,
          })
        : null,
    [open, tree, company.location, company.radiusKm, selection],
  );

  const names = useMemo(
    () =>
      applied.flatMap((id) => {
        const path = pathTo(tree, id);

        if (path === undefined) return [];

        const place = path[path.length - 1]!;

        return [placeLabelOf(place, path[path.length - 2])];
      }),
    [tree, applied],
  );

  return (
    <section aria-label="Locais" ref={container} className="relative mb-4 grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="places-panel"
          className="cursor-pointer rounded-[7px] border border-line bg-panel2 px-[7px] py-0.5 text-xs text-fg hover:border-accent"
          onClick={() => setOpen(!open)}
        >
          Locais
        </button>
        {names.length > 0 && (
          <span
            role="group"
            aria-label="Filtro de locais"
            className="flex items-center gap-1 rounded-[7px] border border-accent bg-panel2 px-2 py-0.5 text-xs"
          >
            Locais: {names.join(", ")}
            <button
              type="button"
              aria-label="Retirar o filtro de locais"
              className="cursor-pointer bg-transparent px-1 py-0 text-sm text-muted hover:text-fg"
              onClick={onRemove}
            >
              ×
            </button>
          </span>
        )}
      </div>
      {open && (
        <div
          id="places-panel"
          role="region"
          aria-label="Escolher locais"
          className="absolute top-full left-0 z-40 mt-1 grid max-h-[80vh] w-[min(44rem,100%)] gap-2 overflow-y-auto rounded-[10px] border border-line bg-panel p-3 shadow-[0_4px_16px_var(--shadow)]"
        >
          {mapViewModel === null ? null : (
            <PlacesMap
              map={mapViewModel}
              location={company.location}
              companyLabel={company.label}
              onToggle={onToggle}
            />
          )}
          <div className="max-h-96 overflow-y-auto">
            <ul className="grid list-none gap-0.5 text-xs">
              <PlaceRows
                node={tree}
                selectedIds={selectedIds}
                ancestorChecked={false}
                isRoot={true}
                commented={commented}
                onToggle={onToggle}
              />
            </ul>
          </div>
          <Toolbar
            aria-label="Seleção de locais"
            className="flex flex-wrap items-center gap-1.5 text-xs"
          >
            {onComment === undefined ? null : (
              <ToolbarButton
                disabled={selection.length === 0}
                className={placeBarButton}
                onClick={onComment}
              >
                Comentar
              </ToolbarButton>
            )}
            <ToolbarButton
              disabled={selection.length === 0}
              className={placeBarButton}
              onClick={onApply}
            >
              Filtrar por estes locais
            </ToolbarButton>
          </Toolbar>
        </div>
      )}
    </section>
  );
});
