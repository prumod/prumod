import { z } from "zod";

/** The message to revert, by its position in the person's conversation. */
export const revertInputSchema = z
  .object({
    position: z.number().int().min(1).max(2_147_483_647),
  })
  .strict();

export type RevertInputDto = z.infer<typeof revertInputSchema>;
