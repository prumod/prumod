import { z } from "zod";

/** Input of the `findConcurso` read action: the name a person gave, as written. */
export const findConcursoInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe(
        "O nome do concurso como a pessoa o escreveu, por exemplo 'mercado de Pombal'; basta uma parte das palavras do título.",
      ),
  })
  .strict();

export type FindConcursoInputDto = z.infer<typeof findConcursoInputSchema>;
