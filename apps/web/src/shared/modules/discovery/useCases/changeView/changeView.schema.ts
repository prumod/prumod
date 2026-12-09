import { z } from "zod";
import { filterEstados } from "../../domain/discoverySearch.js";

const isoDateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const dateRangeSchema = z
  .object({
    from: isoDateString.optional(),
    to: isoDateString.optional(),
  })
  .strict();

export const selectionModes = ["replace", "add", "remove"] as const;

export const selectionTargets = ["lotes", "places"] as const;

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

/** Input of the `setFilters` view action for the filters currently supported by DiscoveryView. */
export const setFiltersInputSchema = z
  .object({
    distanceKm: z.number().int().min(1).max(2000).optional(),
    publicationDate: dateRangeSchema.optional(),
    deadline: dateRangeSchema.optional(),
    estado: z.array(z.enum(filterEstados)).max(20).optional(),
  })
  .strict();

export type SetFiltersInputDto = z.infer<typeof setFiltersInputSchema>;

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
  | { readonly name: "compareLotes"; readonly input: CompareLotesInputDto }
  | { readonly name: "closeComparison"; readonly input: CloseComparisonInputDto };
