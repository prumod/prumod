import { z } from "zod";
import { discoveryViewSchema } from "../../../../../../shared/modules/discovery/discovery.js";
import { commentInputSchema } from "../commentInput.js";

export const MAX_MESSAGE_LENGTH = 4_000;

/** The unsent items one request may attach: the ones the person sees in the assistant's panel. */
export const MAX_ATTACHED_ITEMS = 100;

/** The sentence that refuses a request with more unsent items than one request may attach. */
export const TOO_MANY_ATTACHED_ITEMS = `Pode enviar no máximo ${MAX_ATTACHED_ITEMS} itens com um pedido. Apague alguns antes de enviar.`;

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
    itemIds: z.array(z.uuid()).max(MAX_ATTACHED_ITEMS, TOO_MANY_ATTACHED_ITEMS).default([]),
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

/** The body as the wire carries it: a send's input, or any other JSON value, which the parse refuses. */
export type SendMessageWireBody =
  | SendMessageInputDto
  | null
  | string
  | number
  | boolean
  | readonly never[];

/** An object with a `comment` key, whatever the key holds: the object that a comment on its own is. */
const commentKey = z.looseObject({ comment: z.custom((value) => value !== undefined) });

/**
 * Parses what the browser sends: a comment sent on its own (it has a `comment` key), or a request.
 * Each has its own schema, so a refusal carries the message of the one the person sent, not a union's
 * «Invalid input». A body that is no object is parsed as a request, and refused as one.
 */
export function parseSendMessageInput(data: SendMessageWireBody) {
  return commentKey.safeParse(data).success
    ? commentSendSchema.safeParse(data)
    : requestSchema.safeParse(data);
}

/** The input as the browser or a test sends it; the use case parses it with `parseSendMessageInput`. */
export type SendMessageInputDto = z.input<typeof requestSchema> | z.input<typeof commentSendSchema>;

/** The parsed input: every default applied, so a request's `itemIds` is always present. */
export type SendMessageParsedDto =
  | z.output<typeof requestSchema>
  | z.output<typeof commentSendSchema>;

/** Standalone questions never refer to a stored turn or to another visitor's context. */
export function isStandaloneQuestion(input: SendMessageParsedDto): boolean {
  return "text" in input && input.itemIds.length === 0 && input.position === 1;
}
