import { categorias } from "@prumod/shared/categorias";
import { z } from "zod";

export const setLoteCategoriaInputSchema = z
  .object({
    loteId: z.uuid(),
    categoria: z.literal(categorias.map((categoria) => categoria.id)).nullable(),
  })
  .strict();

export type SetLoteCategoriaInputDto = z.infer<typeof setLoteCategoriaInputSchema>;
