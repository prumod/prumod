import { lotesName, type NovoLote } from "./model.js";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import type { SyntheticEvent } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import type { Modifiers } from "../components/selection/SelectionGestures.js";

export type NovoSelection = {
  readonly selected: ReadonlySet<string>;
  readonly focus: string | null;
  readonly expanded: ReadonlySet<string>;
  onClick(loteId: string, modifiers: Modifiers): void;
  onFocus(loteId: string): void;
  onKey(key: string, modifiers: Modifiers): boolean;
  onDoubleClick(concursoId: string): void;
  onToggleGroup(concursoId: string): void;
  onExpandAll(concursoIds: readonly string[]): void;
};

export function modifiersOf(event: KeyboardEvent | MouseEvent): Modifiers {
  return { ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey };
}

export const rowTone = (selected: boolean) =>
  selected ? "bg-accent-soft shadow-[inset_3px_0_0_var(--color-accent)]" : "hover:bg-panel2";

const marks = {
  altered: {
    path: "M11.5 2.5a1.8 1.8 0 0 1 2.5 2.5L6 13l-3.5 1 1-3.5 8-8Z",
    tone: "text-amber",
    legend: "Alterado",
  },
  expired: {
    path: "M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0ZM8 4.5V8l2.3 1.5",
    tone: "text-danger",
    legend: "Prazo terminado",
  },
  warned: {
    path: "M8 2.2 14.5 13.5h-13ZM8 6.5v3M8 11.5v.1",
    tone: "text-amber",
    legend: "Com avisos",
  },
} as const;

export type MarkKind = keyof typeof marks;

function MarkIcon({ kind }: { kind: MarkKind }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={marks[kind].path} />
    </svg>
  );
}

export function Mark({ kind, label }: { kind: MarkKind; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`ml-1 inline-flex h-5 w-[15px] shrink-0 items-center justify-center align-top ${marks[kind].tone}`}
    >
      <MarkIcon kind={kind} />
    </span>
  );
}

export function Legend({ kinds }: { kinds: readonly MarkKind[] }) {
  return (
    <ul
      aria-label="Legenda"
      className="m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-0.5 p-0 text-caption text-muted"
    >
      {kinds.map((kind) => (
        <li key={kind} className="flex items-center gap-1">
          <span className={`flex ${marks[kind].tone}`}>
            <MarkIcon kind={kind} />
          </span>
          {marks[kind].legend}
        </li>
      ))}
    </ul>
  );
}

const stop = (event: SyntheticEvent) => event.stopPropagation();

export function LoteCheckbox({
  label,
  ids,
  selected,
  onToggle,
}: {
  label: string;
  ids: readonly string[];
  selected: ReadonlySet<string>;
  onToggle: () => void;
}) {
  const count = ids.filter((id) => selected.has(id)).length;
  const checked = count === 0 ? false : count === ids.length ? true : "indeterminate";

  return (
    <span className="inline-flex shrink-0" onClick={stop} onDoubleClick={stop}>
      <Checkbox
        aria-label={label}
        checked={checked}
        onCheckedChange={onToggle}
        className="m-0 inline-flex h-4 w-4 items-center justify-center rounded-[4px] border border-muted bg-panel p-0 text-caption leading-none text-onaccent data-checked:border-accent data-checked:bg-accent data-indeterminate:border-accent data-indeterminate:bg-accent"
      >
        <CheckboxIndicator aria-hidden="true">{count === ids.length ? "✓" : "–"}</CheckboxIndicator>
      </Checkbox>
    </span>
  );
}

export function LoteNumbers({ lotes }: { lotes: readonly NovoLote[] }) {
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
