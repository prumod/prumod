import { z } from "zod";

/**
 * The lote ids of a comparison as the URL or a caller gives them: a repeated id counts once, and
 * the size is 2 to 4 (LoteComparison). The boundary checks the shape; the value object the size.
 */
export const comparisonLoteIdsSchema = z
  .array(z.uuid())
  .transform((ids) => [...new Set(ids)])
  .pipe(z.array(z.uuid()).min(2).max(4));

export const getComparisonInputSchema = z.object({ loteIds: comparisonLoteIdsSchema });
