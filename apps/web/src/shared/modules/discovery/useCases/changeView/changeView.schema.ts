import { z } from "zod";
import {
  filterCategorias,
  filterEstados,
  maxEntidadeIds,
  maxPlaceIds,
  sorts,
} from "../../domain/discoverySearch.js";

const isoDateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const dateRangeSchema = z
  .object({
    from: isoDateString.optional(),
    to: isoDateString.optional(),
  })
  .strict();

/** Whole non-negative euros without VAT, as the valor filter takes them. */
const wholeEuros = z.number().int().min(0).max(1_000_000_000_000);

const valorRangeSchema = z
  .object({
    min: wholeEuros.optional(),
    max: wholeEuros.optional(),
  })
  .strict();

export const selectionModes = ["replace", "add", "remove"] as const;

export const selectionTargets = ["lotes", "places"] as const;

/** The Now screens that `openScreen` opens: the discovery and the company profile. */
export const screens = ["descoberta", "empresa"] as const;

export type Screen = (typeof screens)[number];

/** Input of the `selectLotes` view action (design «Action catalogue»). */
export const selectLotesInputSchema = z
  .object({
    loteIds: z.array(z.string().min(1)).min(1),
    mode: z.enum(selectionModes),
  })
  .strict();

export type SelectLotesInputDto = z.infer<typeof selectLotesInputSchema>;

/** Input of the `clearSelection` view action (design «Action catalogue»). */
export const clearSelectionInputSchema = z
  .object({
    target: z.enum(selectionTargets),
  })
  .strict();

export type ClearSelectionInputDto = z.infer<typeof clearSelectionInputSchema>;

/**
 * Input of the `setFilters` view action: a patch of the filters, in the ids the page keeps
 * (design «Action catalogue»). Only the filters it names change.
 */
export const setFiltersInputSchema = z
  .object({
    distanceKm: z.number().int().min(1).max(2000).optional(),
    publicationDate: dateRangeSchema.optional(),
    deadline: dateRangeSchema.optional(),
    estado: z.array(z.enum(filterEstados)).max(20).optional(),
    valor: valorRangeSchema.optional(),
    entidadeIds: z.array(z.uuid()).max(maxEntidadeIds).optional(),
    categorias: z.array(z.enum(filterCategorias)).max(filterCategorias.length).optional(),
  })
  .strict();

export type SetFiltersInputDto = z.infer<typeof setFiltersInputSchema>;

/** Input of the `clearFilters` view action: none. */
export const clearFiltersInputSchema = z.object({}).strict();

export type ClearFiltersInputDto = z.infer<typeof clearFiltersInputSchema>;

/**
 * Input of the `filterByPlaces` view action: the place ids that replace the place filter; an empty
 * list removes it.
 */
export const filterByPlacesInputSchema = z
  .object({
    placeIds: z.array(z.string().regex(/^[A-Za-z0-9:]{1,24}$/)).max(maxPlaceIds),
  })
  .strict();

export type FilterByPlacesInputDto = z.infer<typeof filterByPlacesInputSchema>;

/** Input of the `setSort` view action. */
export const setSortInputSchema = z
  .object({
    sort: z.enum(sorts),
  })
  .strict();

export type SetSortInputDto = z.infer<typeof setSortInputSchema>;

/** Input of the `openConcurso` view action: the id of a concurso the radius admits. */
export const openConcursoInputSchema = z
  .object({
    concursoId: z.uuid(),
  })
  .strict();

export type OpenConcursoInputDto = z.infer<typeof openConcursoInputSchema>;

/** Input of the `closeConcurso` view action: none. */
export const closeConcursoInputSchema = z.object({}).strict();

export type CloseConcursoInputDto = z.infer<typeof closeConcursoInputSchema>;

/** Input of the `openScreen` view action. */
export const openScreenInputSchema = z
  .object({
    screen: z.enum(screens),
  })
  .strict();

export type OpenScreenInputDto = z.infer<typeof openScreenInputSchema>;

/**
 * Input of the `compareLotes` view action. Any count of uuids reaches the use case, so a size
 * outside 2 to 4 is refused as `comparisonSize` (design «Comparison size»), not as invalid input.
 * The ids are uuids because the database reads them as uuids.
 */
export const compareLotesInputSchema = z
  .object({
    loteIds: z.array(z.uuid()).max(50),
  })
  .strict();

export type CompareLotesInputDto = z.infer<typeof compareLotesInputSchema>;

/** Input of the `closeComparison` view action: none. */
export const closeComparisonInputSchema = z.object({}).strict();

export type CloseComparisonInputDto = z.infer<typeof closeComparisonInputSchema>;

/** Tagged union of view actions handled by ChangeViewUseCase (design «View actions: one use case»). */
export type ViewAction =
  | { readonly name: "selectLotes"; readonly input: SelectLotesInputDto }
  | { readonly name: "clearSelection"; readonly input: ClearSelectionInputDto }
  | { readonly name: "setFilters"; readonly input: SetFiltersInputDto }
  | { readonly name: "clearFilters"; readonly input: ClearFiltersInputDto }
  | { readonly name: "filterByPlaces"; readonly input: FilterByPlacesInputDto }
  | { readonly name: "setSort"; readonly input: SetSortInputDto }
  | { readonly name: "openConcurso"; readonly input: OpenConcursoInputDto }
  | { readonly name: "closeConcurso"; readonly input: CloseConcursoInputDto }
  | { readonly name: "openScreen"; readonly input: OpenScreenInputDto }
  | { readonly name: "compareLotes"; readonly input: CompareLotesInputDto }
  | { readonly name: "closeComparison"; readonly input: CloseComparisonInputDto };
