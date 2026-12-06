import { z } from "zod";

export const getConcursoInputSchema = z
  .object({
    concursoId: z
      .uuid()
      .describe("O identificador do concurso, como o devolvem as pesquisas e findConcurso."),
  })
  .strict();

export type GetConcursoInputDto = z.infer<typeof getConcursoInputSchema>;
