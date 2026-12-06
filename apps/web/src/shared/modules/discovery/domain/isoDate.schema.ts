import { z } from "zod";

/**
 * A real calendar day, YYYY-MM-DD. The text is checked against the date it makes, because a
 * date that rolls over (2026-02-30) or does not exist (2026-13-45) would reach the listing, where
 * shifting it by a day throws.
 */
export const isoDateSchema = z.string().refine((text) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;

  const date = new Date(`${text}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}, "Data inválida; use AAAA-MM-DD.");
