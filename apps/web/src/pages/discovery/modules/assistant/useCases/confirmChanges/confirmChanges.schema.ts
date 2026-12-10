import { z } from "zod";
import { discoveryViewSchema } from "../../../../../../shared/modules/discovery/discovery.js";

/**
 * Input of `ConfirmChangesUseCase` and `confirmChanges.controller.ts` (design «Assistant loop»,
 * «Confirmar?»): the person's answer to each pending data change, the view the page shows now (the
 * resumed run's view actions work on it) and the position the run that continues the request will
 * take. The steps and their inputs come from the stored conversation, never from the browser.
 */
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
