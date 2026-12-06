import { describe, expect, it } from "vitest";
import { InvalidLisbonWallTime, lisbonWallTime } from "./clock";

// Typical tests: Lisbon wall times to instants, and the wall times that do not exist.

describe("lisbonWallTime", () => {
  it("reads a winter wall time as UTC and a summer one as UTC+1", () => {
    expect(lisbonWallTime(2026, 12, 14, 17, 0).getOrThrow()).toEqual(
      new Date("2026-12-14T17:00:00Z"),
    );
    expect(lisbonWallTime(2026, 7, 13, 23, 59).getOrThrow()).toEqual(
      new Date("2026-07-13T22:59:00Z"),
    );
  });

  it.each([
    ["31 February", [2026, 2, 31, 17, 0]],
    ["month 13", [2026, 13, 1, 17, 0]],
    ["hour 24", [2026, 12, 14, 24, 0]],
    ["minute 60", [2026, 12, 14, 17, 60]],
  ] as const)("refuses %s instead of moving to another day", (_, wallTime) => {
    const [year, month, day, hour, minute] = wallTime;
    const result = lisbonWallTime(year, month, day, hour, minute);

    expect(result.isOk).toBe(false);

    if (!result.isOk) {
      expect(result.error).toBeInstanceOf(InvalidLisbonWallTime);
    }
  });
});
