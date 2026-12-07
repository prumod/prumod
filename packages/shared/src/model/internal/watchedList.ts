/** What a list needs to know of its items: their identity, and whether two of one identity are the same. */
export type ItemKind<T> = {
  readonly idOf: (item: T) => string;
  readonly same: (one: T, other: T) => boolean;
};

/**
 * The items of an entity's collection, and what changed in it since the entity was restored, so a
 * repository writes only that. It never changes: `with` returns the list with other current items
 * and the same baseline, and `committed` the list whose baseline is its current items.
 */
export class WatchedList<T> {
  private constructor(
    readonly items: readonly T[],
    private readonly baseline: ReadonlyMap<string, T>,
    private readonly kind: ItemKind<T>,
  ) {}

  /** A list as stored: its items are its baseline, so nothing is new, updated or removed. */
  static restore<T>(items: readonly T[], kind: ItemKind<T>) {
    return new WatchedList(items, new Map(items.map((item) => [kind.idOf(item), item])), kind);
  }

  /** The same baseline with these current items. */
  with(items: readonly T[]) {
    return new WatchedList(items, this.baseline, this.kind);
  }

  /** The current items as the new baseline: what a repository has just written. */
  committed() {
    return WatchedList.restore(this.items, this.kind);
  }

  /** The current items that the baseline lacks. */
  getNewItems() {
    return this.items.filter((item) => !this.baseline.has(this.kind.idOf(item)));
  }

  /** The current items that the baseline holds with other content. */
  getUpdatedItems() {
    return this.items.filter((item) => {
      const before = this.baseline.get(this.kind.idOf(item));

      return before !== undefined && !this.kind.same(before, item);
    });
  }

  /** The baseline items that are no longer current. */
  getRemovedItems() {
    const current = new Set(this.items.map((item) => this.kind.idOf(item)));

    return [...this.baseline.values()].filter((item) => !current.has(this.kind.idOf(item)));
  }
}
