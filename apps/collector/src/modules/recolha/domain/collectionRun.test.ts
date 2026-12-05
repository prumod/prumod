import { describe, expect, it } from "vitest";
import { CollectionRun } from "./collectionRun";
import type { CollectionRunEvent } from "./collectionRun";

// Typical tests: the result each path through a run reaches, and the events a phase refuses.

const listed = CollectionRun.next(CollectionRun.start("2026-12-05"), {
  type: "listed",
  publicationDate: "2026-12-04",
});

function collected(unavailableItems: number, porLerReasons: readonly (string | null)[]) {
  return CollectionRun.next(listed, { type: "collected", unavailableItems, porLerReasons });
}

describe("CollectionRun", () => {
  it("fails on today's date when the feed is unavailable", () => {
    expect(
      CollectionRun.next(CollectionRun.start("2026-12-05"), { type: "feedUnavailable" }),
    ).toEqual({
      phase: "finished",
      result: { outcome: "failed", publicationDate: "2026-12-05", reason: "feedUnavailable" },
    });
  });

  it("finishes «ok» on the listed date when every item is stored and only deferred reasons remain", () => {
    expect(collected(0, ["alteracao", "semLotes"])).toEqual({
      phase: "finished",
      result: { outcome: "ok", publicationDate: "2026-12-04" },
    });
  });

  it("fails with anuncioUnavailable when an item could not be fetched, before reading reasons", () => {
    expect(collected(1, ["unreadablePdf"])).toEqual({
      phase: "finished",
      result: { outcome: "failed", publicationDate: "2026-12-04", reason: "anuncioUnavailable" },
    });
  });

  it.each([
    ["an unexpected reason", "writeRejected 23505"],
    ["a missing reason", null],
  ])("fails with anuncioUnreadable when a «por ler» item has %s", (_, reason) => {
    expect(collected(0, ["semLotes", reason])).toEqual({
      phase: "finished",
      result: { outcome: "failed", publicationDate: "2026-12-04", reason: "anuncioUnreadable" },
    });
  });

  it.each([
    [
      "a started run",
      CollectionRun.start("2026-12-05"),
      { type: "collected", unavailableItems: 0, porLerReasons: [] },
    ],
    ["a listed run", listed, { type: "listed", publicationDate: "2026-12-05" }],
    ["a finished run", collected(0, []), { type: "feedUnavailable" }],
  ] satisfies [string, CollectionRun, CollectionRunEvent][])(
    "throws when %s takes an event it does not accept",
    (_, run, event) => {
      expect(() => CollectionRun.next(run, event)).toThrow(Error);
    },
  );
});
