import { z } from "zod";

/** The message to revert, by its position in the person's conversation. */
export const revertInputSchema = z.object({
  position: z.number().int().min(1),
});

export type RevertInputDto = z.infer<typeof revertInputSchema>;
