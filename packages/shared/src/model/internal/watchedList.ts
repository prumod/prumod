export type ItemKind<T> = {
  readonly idOf: (item: T) => string;
  readonly same: (one: T, other: T) => boolean;
};

export class WatchedList<T> {
  private constructor(
    readonly items: readonly T[],
    private readonly baseline: ReadonlyMap<string, T>,
    private readonly kind: ItemKind<T>,
  ) {}

  static restore<T>(items: readonly T[], kind: ItemKind<T>) {
    return new WatchedList(items, new Map(items.map((item) => [kind.idOf(item), item])), kind);
  }

  with(items: readonly T[]) {
    return new WatchedList(items, this.baseline, this.kind);
  }

  committed() {
    return WatchedList.restore(this.items, this.kind);
  }

  getNewItems() {
    return this.items.filter((item) => !this.baseline.has(this.kind.idOf(item)));
  }

  getUpdatedItems() {
    return this.items.filter((item) => {
      const before = this.baseline.get(this.kind.idOf(item));

      return before !== undefined && !this.kind.same(before, item);
    });
  }

  getRemovedItems() {
    const current = new Set(this.items.map((item) => this.kind.idOf(item)));

    return [...this.baseline.values()].filter((item) => !current.has(this.kind.idOf(item)));
  }
}
