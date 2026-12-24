import { z } from "zod";

const MAX_COMPARISON_INPUT = 50;

export const comparisonLoteIdsSchema = z
  .array(z.uuid())
  .max(MAX_COMPARISON_INPUT)
  .transform((ids) => [...new Set(ids)])
  .pipe(z.array(z.uuid()).min(2).max(4));

export const getComparisonInputSchema = z.object({ loteIds: comparisonLoteIdsSchema });
