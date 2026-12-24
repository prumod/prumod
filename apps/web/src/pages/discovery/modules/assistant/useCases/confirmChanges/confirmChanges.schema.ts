import { z } from "zod";
import { discoveryViewSchema } from "../../../../../../shared/modules/discovery/discovery.js";

export const confirmChangesInputSchema = z
  .object({
    answers: z
      .array(z.object({ stepId: z.uuid(), confirmed: z.boolean() }).strict())
      .min(1)
      .max(10),
    view: discoveryViewSchema,
    position: z.number().int().min(1),
  })
  .strict();

export type ConfirmChangesInputDto = z.infer<typeof confirmChangesInputSchema>;
