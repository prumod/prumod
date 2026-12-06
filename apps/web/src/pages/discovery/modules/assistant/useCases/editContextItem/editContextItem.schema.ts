import { z } from "zod";
import { CONTEXT_TEXT_TOO_LONG, MAX_CONTEXT_TEXT_LENGTH } from "../../domain/ContextItem.entity.js";

/** Input of the person's edit of an unsent comment: the item's id and its new text. */
export const editContextItemInputSchema = z
  .object({
    id: z.uuid(),
    text: z.string().max(MAX_CONTEXT_TEXT_LENGTH, { message: CONTEXT_TEXT_TOO_LONG }),
  })
  .strict();

export type EditContextItemInputDto = z.infer<typeof editContextItemInputSchema>;
