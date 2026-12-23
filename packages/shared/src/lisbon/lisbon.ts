import { err, Exception, ok, type Result } from "../model/model";

// The one place that turns instants into Lisbon's calendar and clocks, and back. An instant is a
// `Date` and is stored in UTC; a calendar date is `YYYY-MM-DD` text, which has no time zone and
// whose text order is its calendar order. Nothing here reads the time zone of the machine.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const lisbonParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function partsOf(instant: Date) {
  const parts = Object.fromEntries(
    lisbonParts.formatToParts(instant).map((part) => [part.type, part.value]),
  );

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

const padded = (value: number, length = 2) => String(value).padStart(length, "0");

/** The Lisbon calendar date of an instant: «2026-12-28». */
export function lisbonDate(instant: Date): string {
  const { year, month, day } = partsOf(instant);

  return `${padded(year, 4)}-${padded(month)}-${padded(day)}`;
}

/** An instant as Lisbon's clocks show it: «28/12/2026 17:00». */
export function lisbonDateTime(instant: Date): string {
  const { year, month, day, hour, minute } = partsOf(instant);

  return `${padded(day)}/${padded(month)}/${year} ${padded(hour)}:${padded(minute)}`;
}

/** Whether year-month-day names a day of the calendar: 2026-02-31 does not. */
export function isCalendarDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * The calendar date `days` after `date`, or before it when negative; both are YYYY-MM-DD. It counts
 * on the UTC calendar, where every day has 24 hours, so a clock change never moves the result.
 */
export function shiftedByDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** The calendar days from `from` to `to`, both YYYY-MM-DD: 1 from a date to the next one. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY;
}

export class InvalidLisbonWallTime extends Exception("InvalidLisbonWallTime")<{
  message: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}> {
  constructor(year: number, month: number, day: number, hour: number, minute: number) {
    super({ year, month, day, hour, minute, message: "No Lisbon clock shows this wall time." });
  }
}

/**
 * The instant at which Lisbon's clocks show this wall time. At the autumn change the earlier of
 * the two instants wins; a wall time skipped in spring moves one hour forward. Returns
 * `InvalidLisbonWallTime` for a wall time no clock shows, such as 31 February or 24:00.
 */
export function lisbonWallTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Result<Date, InvalidLisbonWallTime> {
  if (!isCalendarDate(year, month, day) || hour < 0 || hour > 23 || minute < 0 || minute > 59)
    return err(new InvalidLisbonWallTime(year, month, day, hour, minute));

  const asUtc = Date.UTC(year, month - 1, day, hour, minute);

  // Lisbon is UTC+0 or UTC+1; try the larger offset first so the earlier instant wins.
  for (const offsetHours of [1, 0]) {
    const candidate = new Date(asUtc - offsetHours * HOUR);
    const shown = partsOf(candidate);

    if (
      shown.year === year &&
      shown.month === month &&
      shown.day === day &&
      shown.hour === hour &&
      shown.minute === minute
    )
      return ok(candidate);
  }

  return ok(new Date(asUtc));
}

/** The instant at which Lisbon's clocks show `hour`:00 on `date`, a real YYYY-MM-DD. */
export function lisbonHourOf(date: string, hour: number): Date {
  const [year, month, day] = date.split("-").map(Number);

  return lisbonWallTime(year!, month!, day!, hour, 0).getOrThrow();
}

/**
 * The whole seconds from `now` until Lisbon's next calendar day starts, rounded up. A Lisbon day
 * has 23 or 25 hours when the clocks change, so this is not always at most 86 400.
 */
export function secondsUntilNextLisbonDay(now: Date): number {
  const nextDay = lisbonHourOf(shiftedByDays(lisbonDate(now), 1), 0);

  return Math.ceil((nextDay.getTime() - now.getTime()) / 1000);
}
