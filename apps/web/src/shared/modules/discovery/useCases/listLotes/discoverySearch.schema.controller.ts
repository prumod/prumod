import { z } from "zod";
import { comparisonLoteIdsSchema } from "../getComparison/getComparison.schema.js";
import {
  defaultSearch,
  filterCategorias,
  filterEstados,
  maxEntidadeIds,
  maxPlaceIds,
  normaliseCategorias,
  normaliseEntidadeIds,
  normaliseEstados,
  normalisePlaceIds,
  sorts,
} from "../../domain/discoverySearch.js";
import { placeIdSchema } from "../../domain/placeId.schema.js";

/** A real calendar day, YYYY-MM-DD. A check that throws is no check: it never reaches toISOString on an invalid Date. */
const isoDate = z.string().refine((text) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;

  const date = new Date(`${text}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
});

// Each end falls back on its own, so a valid `from` survives a malformed `to`.
const dateRange = z.object({
  from: isoDate.optional().catch(undefined),
  to: isoDate.optional().catch(undefined),
});

// Whole non-negative euros only; each end falls back on its own so a valid min survives a bad max.
const wholeEuros = z.int().min(0).max(1_000_000_000_000);

const valorRange = z.object({
  min: wholeEuros.optional().catch(undefined),
  max: wholeEuros.optional().catch(undefined),
});

/**
 * Reads the search of the URL: each field that is missing or wrong falls back to its default, so
 * a bad value never spoils the others (design «Discovery view state»). The bounds keep a crafted
 * URL from costing the Worker CPU: an estado list longer than 20, or a distance over 2000 km
 * (more than Portugal spans), falls back too.
 */
export const discoverySearchSchema = z.object({
  distanceKm: z.int().min(1).max(2000).optional().catch(undefined),
  publicationDate: dateRange.catch({}),
  deadline: dateRange.catch({}),
  estado: z
    .array(z.enum(filterEstados))
    .max(20)
    .transform(normaliseEstados)
    .catch([...defaultSearch.estado]),
  valor: valorRange.catch({}),
  entidadeIds: z.array(z.uuid()).max(maxEntidadeIds).transform(normaliseEntidadeIds).catch([]),
  categorias: z.array(z.enum(filterCategorias)).max(20).transform(normaliseCategorias).catch([]),
  // A place id is a CAOP code, «pais:todo» or a special leaf's «:todo» / «:porIdentificar» id;
  // one that the catalogue or the radius does not have is dropped by the listing.
  placeIds: z.array(placeIdSchema).max(maxPlaceIds).transform(normalisePlaceIds).catch([]),
  sort: z.enum(sorts).catch(defaultSearch.sort),
  consultaId: z.uuid().optional().catch(undefined),
  comparisonLoteIds: comparisonLoteIdsSchema.optional().catch(undefined),
});
