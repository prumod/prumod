import { z } from "zod";
import { discoveryViewSchema } from "../../../../../../shared/modules/discovery/discovery.js";
import { commentInputSchema } from "../comment/comment.schema.js";

export const MAX_MESSAGE_LENGTH = 4_000;

/** The unsent items one request may attach: the ones the person sees in the assistant's panel. */
export const MAX_ATTACHED_ITEMS = 100;

const viewAndPosition = {
  view: discoveryViewSchema,
  position: z.number().int().min(1),
};

/**
 * A request: non-empty text (at most 4 000 chars), the unsent items the person sees (`itemIds`;
 * the server attaches only those still unsent and the person's), the page's current view and the
 * expected message position.
 */
const requestSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, "Escreva um pedido antes de enviar.")
      .max(MAX_MESSAGE_LENGTH, `O pedido não pode exceder ${MAX_MESSAGE_LENGTH} caracteres.`),
    itemIds: z.array(z.uuid()).max(MAX_ATTACHED_ITEMS).default([]),
    ...viewAndPosition,
  })
  .strict();

/**
 * One comment sent on its own («Enviar ao assistente»): the comment is the message, and nothing
 * else of the person's unsent context goes with it. Its text is 1 to 2 000 characters.
 */
const commentSendSchema = z
  .object({
    comment: commentInputSchema.refine((input) => input.text.trim() !== "", {
      message: "Escreva o comentário antes de enviar.",
    }),
    ...viewAndPosition,
  })
  .strict();

export const sendMessageInputSchema = z.union([requestSchema, commentSendSchema]);

/** The input as the browser or a test sends it; the use case parses it with `sendMessageInputSchema`. */
export type SendMessageInputDto = z.input<typeof sendMessageInputSchema>;

/** The parsed input: every default applied, so `itemIds` is always present. */
export type SendMessageParsedDto = z.output<typeof sendMessageInputSchema>;
