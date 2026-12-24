import { z } from "zod";
import { discoveryViewSchema } from "../../../../../../shared/modules/discovery/discovery.js";
import { commentInputSchema } from "../commentInput.js";

export const MAX_MESSAGE_LENGTH = 4_000;

export const MAX_ATTACHED_ITEMS = 100;

export const TOO_MANY_ATTACHED_ITEMS = `Pode enviar no máximo ${MAX_ATTACHED_ITEMS} itens com um pedido. Apague alguns antes de enviar.`;

const viewAndPosition = {
  view: discoveryViewSchema,
  position: z.number().int().min(1),
};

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

const commentSendSchema = z
  .object({
    comment: commentInputSchema.refine((input) => input.text.trim() !== "", {
      message: "Escreva o comentário antes de enviar.",
    }),
    ...viewAndPosition,
  })
  .strict();

export type SendMessageWireBody =
  | SendMessageInputDto
  | null
  | string
  | number
  | boolean
  | readonly never[];

const commentKey = z.looseObject({ comment: z.custom((value) => value !== undefined) });

export function parseSendMessageInput(data: SendMessageWireBody) {
  return commentKey.safeParse(data).success
    ? commentSendSchema.safeParse(data)
    : requestSchema.safeParse(data);
}

export type SendMessageInputDto = z.input<typeof requestSchema> | z.input<typeof commentSendSchema>;

export type SendMessageParsedDto =
  | z.output<typeof requestSchema>
  | z.output<typeof commentSendSchema>;

export function isStandaloneQuestion(input: SendMessageParsedDto): boolean {
  return "text" in input && input.itemIds.length === 0 && input.position === 1;
}
