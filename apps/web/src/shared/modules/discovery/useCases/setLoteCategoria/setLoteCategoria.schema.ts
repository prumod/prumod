import { categorias } from "@prumod/shared/categorias";
import { z } from "zod";

/**
 * Input of `setLoteCategoria` (design «Action catalogue»): a lote and an annex I categoria, or
 * `null` for «Repor categoria do CPV». It carries no company and no subcategoria.
 */
export const setLoteCategoriaInputSchema = z
  .object({
    loteId: z.uuid(),
    categoria: z.literal(categorias.map((categoria) => categoria.id)).nullable(),
  })
  .strict();

export type SetLoteCategoriaInputDto = z.infer<typeof setLoteCategoriaInputSchema>;
