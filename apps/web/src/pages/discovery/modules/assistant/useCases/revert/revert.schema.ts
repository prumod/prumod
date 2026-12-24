import { z } from "zod";

export const revertInputSchema = z
  .object({
    position: z.number().int().min(1).max(2_147_483_647),
  })
  .strict();

export type RevertInputDto = z.infer<typeof revertInputSchema>;
