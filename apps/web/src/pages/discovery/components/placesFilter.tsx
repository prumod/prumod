import { Toolbar, ToolbarButton } from "@ui-sdk/react/toolbar";
import { useState } from "react";
import { CommentedMark } from "./context/commentedMark.js";
import { PlacesMap } from "./placesMap/placesMap.js";
import { PlacesMapViewModel } from "../viewModels/placesMap.viewModel.js";
import {
  isPlaceChecked,
  leafCountOf,
  pathTo,
  placeLabelOf,
} from "../../../shared/modules/discovery/discovery.js";
import type { PlaceNode } from "../../../shared/modules/discovery/discovery.js";

export type PlacesFilterProps = {
  /** «Todo o país» with every place inside the radius, counted under the current filters. */
  tree: PlaceNode;
  /** The company's place on the map: its label, its location and the radius around it. */
  company: {
    readonly label: string;
    readonly location: { readonly latitude: number; readonly longitude: number };
    readonly radiusKm: number;
  };
  /** The place filter as applied, by place id. */
  applied: readonly string[];
  /** What the person has ticked, not yet applied; it changes no lote. */
  selection: readonly string[];
  /** The places that one of the person's comments refers to. */
  commented: ReadonlySet<string>;
  onToggle: (placeId: string) => void;
  onApply: () => void;
  onComment: () => void;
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
  tree: PlaceNode;
  selection: readonly string[];
  commented: ReadonlySet<string>;
  onToggle: (placeId: string) => void;
}) {
  const { node, parent, tree, selection, commented, onToggle } = props;

  // The tree lists only the places with lotes under the current filters; a place that is ticked
  // stays, so the person can still untick it.
  const shown = node.children.filter(
    (child) => child.lotes > 0 || isPlaceChecked(tree, selection, child.id),
  );

  return (
    <li>
      <div data-place-id={node.id} className="flex items-center gap-2 py-0.5">
        <input
          type="checkbox"
          aria-label={placeLabelOf(node, parent)}
          className="m-0 w-auto p-0 accent-accent"
          checked={isPlaceChecked(tree, selection, node.id)}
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
              tree={tree}
              selection={selection}
              commented={commented}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * The location filter: a button that opens a checkbox tree of the places inside the radius, and
 * the place filter as a tag. Ticking a place only selects it; «Filtrar por estes locais» applies
 * the selection as the filter.
 */
export function PlacesFilter(props: PlacesFilterProps) {
  const [open, setOpen] = useState(false);

  const { tree, company, applied, selection, commented, onToggle, onApply, onComment, onRemove } =
    props;

  const names = applied.flatMap((id) => {
    const path = pathTo(tree, id);

    if (path === undefined) return [];

    const place = path[path.length - 1]!;

    return [placeLabelOf(place, path[path.length - 2])];
  });

  return (
    <section aria-label="Locais" className="mb-4 grid gap-2">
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
          className="grid gap-2 rounded-lg border border-line bg-panel p-3"
        >
          <PlacesMap
            map={PlacesMapViewModel.fromDomain({
              tree,
              location: company.location,
              radiusKm: company.radiusKm,
              selection,
            })}
            location={company.location}
            companyLabel={company.label}
            onToggle={onToggle}
          />
          <div className="max-h-96 overflow-y-auto">
            <ul className="grid list-none gap-0.5 text-xs">
              <PlaceRows
                node={tree}
                tree={tree}
                selection={selection}
                commented={commented}
                onToggle={onToggle}
              />
            </ul>
          </div>
          <Toolbar
            aria-label="Seleção de locais"
            className="flex flex-wrap items-center gap-1.5 text-xs"
          >
            <ToolbarButton
              disabled={selection.length === 0}
              className={placeBarButton}
              onClick={onComment}
            >
              Comentar
            </ToolbarButton>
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
}
