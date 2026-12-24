import { err, Exception, ok, type Result } from "@prumod/shared/model";

export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now() {
    return new Date();
  }
}

export class FixedClock implements Clock {
  constructor(private readonly instant: Date) {}

  now() {
    return new Date(this.instant);
  }
}

const lisbonParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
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
    second: Number(parts.second),
  };
}

export function lisbonDate(instant: Date): string {
  const { year, month, day } = partsOf(instant);

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isCalendarDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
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

  for (const offsetHours of [1, 0]) {
    const candidate = new Date(asUtc - offsetHours * 3_600_000);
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
