import { z } from "zod";
import {
  defaultSearch,
  filterEstados,
  normaliseEstados,
  sorts,
} from "../../domain/discoverySearch.js";

/** A real calendar day, YYYY-MM-DD. A check that throws is no check: it never reaches toISOString on an invalid Date. */
const isoDate = z.string().refine((text) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;

  const date = new Date(`${text}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
});

const dateRange = z.object({ from: isoDate.optional(), to: isoDate.optional() });

/**
 * Reads the search of the URL: each field that is missing or wrong falls back to its default, so
 * a bad value never spoils the others (design «Discovery view state»).
 */
export const discoverySearchSchema = z.object({
  distanceKm: z.int().min(1).optional().catch(undefined),
  publicationDate: dateRange.catch({}),
  deadline: dateRange.catch({}),
  estado: z
    .array(z.enum(filterEstados))
    .transform(normaliseEstados)
    .catch([...defaultSearch.estado]),
  sort: z.enum(sorts).catch(defaultSearch.sort),
});
