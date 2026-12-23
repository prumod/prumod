import { z } from "zod";

const FIRST_YEAR = 1900;
const LAST_YEAR = 9998;

export const isoDateSchema = z.string().refine((text) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;

  const year = Number(text.slice(0, 4));

  if (year < FIRST_YEAR || year > LAST_YEAR) return false;

  const date = new Date(`${text}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}, "Data inválida; use AAAA-MM-DD, de 1900 a 9998.");
