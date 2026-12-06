import { z } from "zod";
import { CITABLE_FIELDS } from "../../domain/CitationSource.value.js";
import { INVALID_EXCERPT_MESSAGE, isValidExcerpt } from "../../domain/Citation.value.js";
import {
  CITATION_NOTE_TOO_LONG,
  MAX_CONTEXT_TEXT_LENGTH,
} from "../../domain/ContextItem.entity.js";

/**
 * Input of the `cite` action: the concurso, the field the excerpt comes from, the excerpt (1 to
 * 1 000 characters, and not only whitespace) and an optional note (up to 2 000). The obra needs its
 * lote, and the descrição das alterações needs the alteração that gave it; no other field takes
 * either.
 */
export const citeInputSchema = z
  .object({
    concursoId: z.uuid(),
    field: z.enum(CITABLE_FIELDS),
    loteId: z.uuid().optional(),
    anuncioId: z.uuid().optional(),
    excerpt: z.string().refine(isValidExcerpt, { message: INVALID_EXCERPT_MESSAGE }),
    note: z.string().max(MAX_CONTEXT_TEXT_LENGTH, { message: CITATION_NOTE_TOO_LONG }).optional(),
  })
  .strict()
  .refine((input) => (input.field === "obra") === (input.loteId !== undefined), {
    message: "Indique o lote da obra, e só ela.",
  })
  .refine((input) => (input.field === "descricaoAlteracoes") === (input.anuncioId !== undefined), {
    message: "Indique a alteração da descrição das alterações, e só ela.",
  });

export type CiteInputDto = z.infer<typeof citeInputSchema>;
