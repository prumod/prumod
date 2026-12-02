import { z } from "zod";
import {
  defaultSearch,
  filterEstados,
  normaliseEstados,
  sorts,
} from "../../domain/discoverySearch.js";

const isoDate = z.string().refine((text) => {
  const date = new Date(`${text}T00:00:00Z`);

  return /^\d{4}-\d{2}-\d{2}$/.test(text) && date.toISOString().startsWith(text);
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
