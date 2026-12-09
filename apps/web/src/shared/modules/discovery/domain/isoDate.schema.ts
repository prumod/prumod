import { z } from "zod";

/** The first and last year a date may have: the listing shifts a date by a day, and the database reads the result. */
const FIRST_YEAR = 1900;
const LAST_YEAR = 9998;

/**
 * A real calendar day, YYYY-MM-DD, from the year 1900 to 9998. The text is checked against the
 * date it makes, because a date that rolls over (2026-02-30) or does not exist (2026-13-45) would
 * reach the listing, where shifting it by a day throws. The years are bounded because the day
 * before 0000-01-01 and the day after 9999-12-31 are no `YYYY-MM-DD` text, so the database
 * would refuse them.
 */
export const isoDateSchema = z.string().refine((text) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;

  const year = Number(text.slice(0, 4));

  if (year < FIRST_YEAR || year > LAST_YEAR) return false;

  const date = new Date(`${text}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}, "Data inválida; use AAAA-MM-DD, de 1900 a 9998.");
