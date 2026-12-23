import { describe, expect, it } from "vitest";
import {
  daysBetween,
  InvalidLisbonWallTime,
  lisbonDate,
  lisbonDateTime,
  lisbonHourOf,
  lisbonWallTime,
  secondsUntilNextLisbonDay,
  shiftedByDays,
} from "./lisbon";

// Typical tests: instants to Lisbon's calendar and clocks and back, across both clock changes. In
// 2026 Lisbon's clocks go forward on 29/03 and back on 25/10, both at 01:00 UTC. `bun run
// test:timezones` runs them on machines in other time zones, which must change nothing.

describe("lisbonDate and lisbonDateTime", () => {
  it.each([
    ["a winter instant, on UTC", "2026-12-28T17:00:00Z", "2026-12-28", "28/12/2026 17:00"],
    ["the last minute of a winter day", "2026-12-28T23:59:59Z", "2026-12-28", "28/12/2026 23:59"],
    [
      "a summer night, a day ahead of UTC",
      "2026-07-02T23:05:00Z",
      "2026-07-03",
      "03/07/2026 00:05",
    ],
    ["the minute before spring's change", "2026-03-29T00:59:00Z", "2026-03-29", "29/03/2026 00:59"],
    ["spring's change", "2026-03-29T01:00:00Z", "2026-03-29", "29/03/2026 02:00"],
    [
      "the first 01:30 of autumn's change",
      "2026-10-25T00:30:00Z",
      "2026-10-25",
      "25/10/2026 01:30",
    ],
    [
      "the second 01:30 of autumn's change",
      "2026-10-25T01:30:00Z",
      "2026-10-25",
      "25/10/2026 01:30",
    ],
  ])("shows %s", (_, instant, date, dateTime) => {
    expect(lisbonDate(new Date(instant))).toBe(date);
    expect(lisbonDateTime(new Date(instant))).toBe(dateTime);
  });
});

describe("lisbonWallTime", () => {
  it.each([
    ["a winter wall time as UTC", [2026, 12, 14, 17, 0], "2026-12-14T17:00:00Z"],
    ["a summer wall time as UTC+1", [2026, 7, 13, 23, 59], "2026-07-13T22:59:00Z"],
    ["a wall time skipped in spring, one hour later", [2026, 3, 29, 1, 30], "2026-03-29T01:30:00Z"],
    ["a wall time shown twice in autumn, the first", [2026, 10, 25, 1, 30], "2026-10-25T00:30:00Z"],
    ["the end of the 23-hour day", [2026, 3, 29, 23, 59], "2026-03-29T22:59:00Z"],
    ["the end of the 25-hour day", [2026, 10, 25, 23, 59], "2026-10-25T23:59:00Z"],
  ] as const)("reads %s", (_, [year, month, day, hour, minute], instant) => {
    expect(lisbonWallTime(year, month, day, hour, minute).getOrThrow()).toEqual(new Date(instant));
  });

  it.each([
    ["31 February", [2026, 2, 31, 17, 0]],
    ["month 13", [2026, 13, 1, 17, 0]],
    ["hour 24", [2026, 12, 14, 24, 0]],
    ["minute 60", [2026, 12, 14, 17, 60]],
  ] as const)("refuses %s instead of moving to another day", (_, wallTime) => {
    const [year, month, day, hour, minute] = wallTime;
    const result = lisbonWallTime(year, month, day, hour, minute);

    expect(result.isOk ? null : result.error).toBeInstanceOf(InvalidLisbonWallTime);
  });
});

describe("shiftedByDays and daysBetween", () => {
  it.each([
    ["across Lisbon's spring change", "2026-03-28", 2, "2026-03-30"],
    ["across Lisbon's autumn change", "2026-10-24", 2, "2026-10-26"],
    ["back across Lisbon's autumn change", "2026-10-26", -2, "2026-10-24"],
    ["across Los Angeles's spring change", "2026-03-07", 2, "2026-03-09"],
    ["across Los Angeles's autumn change", "2026-10-31", 2, "2026-11-02"],
    ["across the end of a leap February", "2028-02-28", 2, "2028-03-01"],
    ["across the end of a year", "2026-12-31", 1, "2027-01-01"],
  ])("counts calendar days %s", (_, date, days, shifted) => {
    expect(shiftedByDays(date, days)).toBe(shifted);
    expect(daysBetween(date, shifted)).toBe(days);
  });

  it("names each day of a year once, in order", () => {
    const dates = Array.from({ length: 365 }, (_, offset) => shiftedByDays("2026-01-01", offset));

    expect(new Set(dates).size).toBe(365);
    expect(dates.toSorted()).toEqual(dates);
    expect(dates.at(-1)).toBe("2026-12-31");
  });
});

describe("lisbonHourOf", () => {
  it("keeps 17:00 on Lisbon's clocks on both sides of a change", () => {
    expect(lisbonHourOf("2026-03-28", 17)).toEqual(new Date("2026-03-28T17:00:00Z"));
    expect(lisbonHourOf("2026-03-29", 17)).toEqual(new Date("2026-03-29T16:00:00Z"));
  });
});

describe("secondsUntilNextLisbonDay", () => {
  it.each([
    ["an ordinary day has 24 hours", "2026-12-02T00:00:00Z", 24 * 3600],
    ["spring's change day has 23", "2026-03-29T00:00:00Z", 23 * 3600],
    ["autumn's change day has 25", "2026-10-24T23:00:00Z", 25 * 3600],
    ["summer's midnight is 23:00 UTC", "2026-07-02T22:55:00Z", 5 * 60],
    ["a part of a second counts as one", "2026-12-02T23:59:59.001Z", 1],
  ])("%s", (_, now, seconds) => {
    expect(secondsUntilNextLisbonDay(new Date(now))).toBe(seconds);
  });
});
