import { z } from "zod";

/** The most ids a comparison's input may hold before duplicates go; the size itself is 2 to 4. */
const MAX_COMPARISON_INPUT = 50;

/**
 * The lote ids of a comparison as the URL or a caller gives them: a repeated id counts once, and
 * the size is 2 to 4 (LoteComparison). The boundary checks the shape; the value object the size.
 */
export const comparisonLoteIdsSchema = z
  .array(z.uuid())
  // The cap comes before the work: a crafted list must not cost the Worker a pass over thousands of ids.
  .max(MAX_COMPARISON_INPUT)
  .transform((ids) => [...new Set(ids)])
  .pipe(z.array(z.uuid()).min(2).max(4));

export const getComparisonInputSchema = z.object({ loteIds: comparisonLoteIdsSchema });
