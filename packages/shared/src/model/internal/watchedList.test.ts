import { describe, expect, it } from "vitest";
import { WatchedList } from "./watchedList";

// Typical tests: what a collection reports as changed since it was restored.

type Item = {
  readonly id: string;
  readonly name: string;
  readonly tags: readonly string[];
  readonly at: Date;
};

const item = (
  id: string,
  name = id,
  tags: readonly string[] = [],
  at = new Date("2026-12-01T10:00:00Z"),
): Item => ({
  id,
  name,
  tags,
  at,
});

const kind = {
  idOf: (each: Item) => each.id,
  same: (one: Item, other: Item) =>
    one.name === other.name &&
    one.tags.join() === other.tags.join() &&
    one.at.getTime() === other.at.getTime(),
};

const restored = () => WatchedList.restore([item("a"), item("b")], kind);

describe("WatchedList", () => {
  it("reports nothing as changed right after it is restored", () => {
    // result verification
    const list = restored();

    expect(list.items).toEqual([item("a"), item("b")]);
    expect(list.getNewItems()).toEqual([]);
    expect(list.getUpdatedItems()).toEqual([]);
    expect(list.getRemovedItems()).toEqual([]);
  });

  it("reports an item that was not there as new", () => {
    // result verification
    const list = restored().with([item("a"), item("b"), item("c")]);

    expect(list.getNewItems()).toEqual([item("c")]);
    expect(list.getUpdatedItems()).toEqual([]);
  });

  it("reports an item that is there with other content as updated, comparing nested values and dates", () => {
    // result verification
    const same = restored().with([item("a", "a", [], new Date("2026-12-01T10:00:00Z")), item("b")]);

    expect(same.getUpdatedItems()).toEqual([]);

    const changed = restored().with([item("a", "renamed"), item("b", "b", ["x"])]);

    expect(changed.getUpdatedItems().map((each) => each.id)).toEqual(["a", "b"]);
    expect(
      restored()
        .with([item("a", "a", [], new Date("2026-12-02T10:00:00Z")), item("b")])
        .getUpdatedItems(),
    ).toEqual([item("a", "a", [], new Date("2026-12-02T10:00:00Z"))]);
  });

  it("reports an item that is gone as removed", () => {
    // result verification
    const list = restored().with([item("a")]);

    expect(list.getRemovedItems()).toEqual([item("b")]);
  });

  it("keeps the baseline across several changes, and forgets it once committed", () => {
    // state verification
    const twice = restored()
      .with([item("a"), item("b"), item("c")])
      .with([item("a"), item("b"), item("c", "c2")]);

    expect(twice.getNewItems()).toEqual([item("c", "c2")]);

    const committed = twice.committed();

    expect(committed.items).toEqual(twice.items);
    expect(committed.getNewItems()).toEqual([]);
    expect(committed.getUpdatedItems()).toEqual([]);
  });
});
