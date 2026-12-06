import { z } from "zod";
import { discoveryViewSchema } from "../../../../../../shared/modules/discovery/discovery.js";

export const MAX_MESSAGE_LENGTH = 4_000;

/**
 * Input of `SendMessageUseCase` and `sendMessage.controller.ts` (PRD story 33, design A29/A3):
 * non-empty text (at most 4 000 chars), the page's current view (its search and its selection),
 * and the expected message position.
 */
export const sendMessageInputSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, "Escreva um pedido antes de enviar.")
      .max(MAX_MESSAGE_LENGTH, `O pedido não pode exceder ${MAX_MESSAGE_LENGTH} caracteres.`),
    view: discoveryViewSchema,
    position: z.number().int().min(1),
  })
  .strict();

export type SendMessageInputDto = z.infer<typeof sendMessageInputSchema>;
