import { z } from "zod";
import type { DiscoveryView } from "../../domain/DiscoveryView.value.js";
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
import { isoDateSchema } from "../../domain/isoDate.schema.js";
import { placeIdSchema } from "../../domain/placeId.schema.js";

// Each end falls back on its own, so a valid `from` survives a malformed `to`.
const dateRange = z.object({
  from: isoDateSchema.optional().catch(undefined),
  to: isoDateSchema.optional().catch(undefined),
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

/**
 * Reads the search that the browser sends with a request to the assistant. Unlike the URL's, it
 * never falls back: a value that is wrong is a forged or broken request and is refused, so it costs
 * no daily request and no model call. Every field but `distanceKm`, `consultaId` and
 * `comparisonLoteIds` is required: a field that is missing is refused, not defaulted.
 */
const discoverySearchWireSchema = z.strictObject({
  distanceKm: z.int().min(1).max(2000).optional(),
  publicationDate: z.strictObject({ from: isoDateSchema.optional(), to: isoDateSchema.optional() }),
  deadline: z.strictObject({ from: isoDateSchema.optional(), to: isoDateSchema.optional() }),
  estado: z.array(z.enum(filterEstados)).max(20).transform(normaliseEstados),
  valor: z.strictObject({ min: wholeEuros.optional(), max: wholeEuros.optional() }),
  entidadeIds: z.array(z.uuid()).max(maxEntidadeIds).transform(normaliseEntidadeIds),
  categorias: z.array(z.enum(filterCategorias)).max(20).transform(normaliseCategorias),
  placeIds: z.array(placeIdSchema).max(maxPlaceIds).transform(normalisePlaceIds),
  sort: z.enum(sorts),
  consultaId: z.uuid().optional(),
  comparisonLoteIds: comparisonLoteIdsSchema.optional(),
});

const maxSelected = 1_000;

/**
 * Reads what the browser sends of the whole view: its search and its in-memory selection (design
 * «Discovery view state», Wire). The selection holds lote uuids and place ids, both bounded.
 */
export const discoveryViewSchema = z.strictObject({
  search: discoverySearchWireSchema,
  selection: z.strictObject({
    loteIds: z.array(z.uuid()).max(maxSelected),
    placeIds: z.array(placeIdSchema).max(maxSelected),
  }),
});

export type DiscoveryViewDto = z.infer<typeof discoveryViewSchema>;

/** The wire form of a view: its search and its selection, as plain data. */
export function viewDtoOf(view: DiscoveryView): DiscoveryViewDto {
  return {
    search: view.search,
    selection: { loteIds: [...view.selection.loteIds], placeIds: [...view.selection.placeIds] },
  };
}
