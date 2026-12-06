/**
 * The lote selection in memory: the selected ids, the anchor a range starts from, and the row with
 * the keyboard focus. A reload loses it (PRD story 27).
 */
export type LoteSelection = {
  readonly loteIds: readonly string[];
  readonly anchor: string | null;
  readonly focus: string | null;
};

/** Ctrl stands for ⌘ too. */
export type Modifiers = { readonly ctrl: boolean; readonly shift: boolean };

const emptySelection: LoteSelection = { loteIds: [], anchor: null, focus: null };

/**
 * The Windows 11 Explorer gestures over the lotes the table shows, in its order (PRD story 24).
 * Lotes of a collapsed group are not visible, so no gesture reaches them.
 */
export class SelectionGestures {
  static readonly empty = emptySelection;

  /** A selection that the assistant's reply made: the focus goes to its last lote. */
  static of(loteIds: readonly string[]): LoteSelection {
    return { loteIds, anchor: loteIds[0] ?? null, focus: loteIds.at(-1) ?? null };
  }

  constructor(private readonly visible: readonly string[]) {}

  /** Click replaces the selection; Ctrl+click toggles one lote; Shift+click selects the range. */
  click(selection: LoteSelection, loteId: string, { ctrl, shift }: Modifiers): LoteSelection {
    if (shift) return this.rangeTo(selection, loteId);

    if (ctrl) return { ...this.toggle(selection, loteId), focus: loteId };

    return { loteIds: [loteId], anchor: loteId, focus: loteId };
  }

  /** The keyboard focus reached a row, by Tab or a click, without changing the selection. */
  focus(selection: LoteSelection, loteId: string): LoteSelection {
    return selection.focus === loteId ? selection : { ...selection, focus: loteId };
  }

  /**
   * ↑/↓ move the focus and replace the selection, Shift+↑/↓ extend the range, Ctrl+↑/↓ move only
   * the focus, Space toggles the focused lote, Ctrl+A selects every visible lote and Escape clears.
   * Any other key is not a selection key: the answer is null.
   */
  key(selection: LoteSelection, key: string, { ctrl, shift }: Modifiers): LoteSelection | null {
    switch (key) {
      case "ArrowDown":
      case "ArrowUp": {
        const target = this.step(selection.focus, key === "ArrowDown" ? 1 : -1);

        if (target === null) return selection;

        if (ctrl) return { ...selection, focus: target };

        if (shift) return this.rangeTo(selection, target);

        return { loteIds: [target], anchor: target, focus: target };
      }

      case " ":
        return selection.focus === null ? selection : this.toggle(selection, selection.focus);

      case "a":
      case "A":
        return ctrl
          ? {
              ...selection,
              loteIds: [...this.visible],
              focus: selection.focus ?? this.visible[0] ?? null,
            }
          : null;

      case "Escape":
        return SelectionGestures.clear(selection);

      default:
        return null;
    }
  }

  /** Only visible lotes stay selected: a filter or a collapsed group removes the others (PRD rule 2). */
  prune(selection: LoteSelection): LoteSelection {
    const visible = new Set(this.visible);
    const keep = (id: string | null) => (id !== null && visible.has(id) ? id : null);
    const loteIds = selection.loteIds.filter((id) => visible.has(id));

    if (
      loteIds.length === selection.loteIds.length &&
      keep(selection.anchor) === selection.anchor &&
      keep(selection.focus) === selection.focus
    )
      return selection;

    return { loteIds, anchor: keep(selection.anchor), focus: keep(selection.focus) };
  }

  /** Empties the selection and keeps the focus where it is. */
  static clear(selection: LoteSelection): LoteSelection {
    return selection.loteIds.length === 0 ? selection : { ...selection, loteIds: [], anchor: null };
  }

  private toggle(selection: LoteSelection, loteId: string): LoteSelection {
    const loteIds = selection.loteIds.includes(loteId)
      ? selection.loteIds.filter((id) => id !== loteId)
      : [...selection.loteIds, loteId];

    return { ...selection, loteIds, anchor: loteId };
  }

  /** The visible lotes from the anchor to the target, both included; the anchor stays. */
  private rangeTo(selection: LoteSelection, target: string): LoteSelection {
    const anchor = selection.anchor ?? selection.focus ?? target;
    const from = this.visible.indexOf(anchor);
    const to = this.visible.indexOf(target);

    if (from === -1 || to === -1) return { loteIds: [target], anchor: target, focus: target };

    return {
      loteIds: this.visible.slice(Math.min(from, to), Math.max(from, to) + 1),
      anchor,
      focus: target,
    };
  }

  /** The visible lote next to the focused one, or the first or last when nothing has the focus. */
  private step(focus: string | null, by: 1 | -1): string | null {
    const at = focus === null ? -1 : this.visible.indexOf(focus);

    if (at === -1) return (by === 1 ? this.visible[0] : this.visible.at(-1)) ?? null;

    return this.visible[Math.min(this.visible.length - 1, Math.max(0, at + by))] ?? null;
  }
}
