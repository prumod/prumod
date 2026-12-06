import { z } from "zod";
import { placeIdSchema } from "../../../../../../shared/modules/discovery/discovery.js";
import { CONTEXT_TEXT_TOO_LONG, MAX_CONTEXT_TEXT_LENGTH } from "../../domain/ContextItem.entity.js";

export const MAX_COMMENT_TARGETS = 100;

/**
 * Input of the `comment` action: the lotes or the places the comment refers to, by id, and its
 * text (0 to 2 000 characters). Exactly one of the two lists is given and it is not empty.
 */
export const commentInputSchema = z
  .object({
    loteIds: z.array(z.uuid()).min(1).max(MAX_COMMENT_TARGETS).optional(),
    placeIds: z.array(placeIdSchema).min(1).max(MAX_COMMENT_TARGETS).optional(),
    text: z.string().max(MAX_CONTEXT_TEXT_LENGTH, { message: CONTEXT_TEXT_TOO_LONG }),
  })
  .strict()
  .refine((input) => (input.loteIds === undefined) !== (input.placeIds === undefined), {
    message: "Indique os lotes ou os locais do comentário, não ambos.",
  });

export type CommentInputDto = z.infer<typeof commentInputSchema>;
