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

const dateRange = z.object({
  from: isoDateSchema.optional().catch(undefined),
  to: isoDateSchema.optional().catch(undefined),
});

const wholeEuros = z.int().min(0).max(1_000_000_000_000);

const valorRange = z.object({
  min: wholeEuros.optional().catch(undefined),
  max: wholeEuros.optional().catch(undefined),
});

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
  placeIds: z.array(placeIdSchema).max(maxPlaceIds).transform(normalisePlaceIds).catch([]),
  sort: z.enum(sorts).catch(defaultSearch.sort),
  consultaId: z.uuid().optional().catch(undefined),
  comparisonLoteIds: comparisonLoteIdsSchema.optional().catch(undefined),
});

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

export const discoveryViewSchema = z.strictObject({
  search: discoverySearchWireSchema,
  selection: z.strictObject({
    loteIds: z.array(z.uuid()).max(maxSelected),
    placeIds: z.array(placeIdSchema).max(maxSelected),
  }),
});

export type DiscoveryViewDto = z.infer<typeof discoveryViewSchema>;

export function viewDtoOf(view: DiscoveryView): DiscoveryViewDto {
  return {
    search: view.search,
    selection: { loteIds: [...view.selection.loteIds], placeIds: [...view.selection.placeIds] },
  };
}
