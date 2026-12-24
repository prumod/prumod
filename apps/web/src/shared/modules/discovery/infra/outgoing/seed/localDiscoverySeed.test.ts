import { lisbonDateTime } from "@prumod/shared/lisbon";
import { describe, expect, it } from "vitest";
import { localDiscoverySeed } from "./localDiscoverySeed.js";

// Typical tests: the fictional data counts its days on Lisbon's calendar, not on UTC's.

describe("localDiscoverySeed", () => {
  it("takes the Lisbon day as today in the first hour of a summer day, still yesterday in UTC", () => {
    const { recolhas } = localDiscoverySeed(new Date("2026-07-14T23:30:00Z"));

    expect([...recolhas.keys()].toSorted().at(-1)).toBe("2026-07-15");
  });

  it.each([
    ["in summer", "2026-07-15T10:00:00Z"],
    ["over the spring change", "2026-03-25T10:00:00Z"],
    ["over the autumn change", "2026-10-21T10:00:00Z"],
  ])("puts every prazo at 17:00 on Lisbon's clocks %s", (_, now) => {
    const prazos = [...localDiscoverySeed(new Date(now)).concursos.values()].flatMap(
      ({ deadline }) => (deadline === null ? [] : [lisbonDateTime(deadline).slice(-5)]),
    );

    expect(prazos.length).toBeGreaterThan(0);
    expect(new Set(prazos)).toEqual(new Set(["17:00"]));
  });
});
