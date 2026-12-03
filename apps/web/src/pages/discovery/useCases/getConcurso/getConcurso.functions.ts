import { createServerFn } from "@tanstack/react-start";
import { PlaceCatalogue } from "@prumod/shared/places";
import { z } from "zod";
import { approvedContext } from "../../../../server/modules/access/context.server.js";
import type { ConcursoOutcome } from "../../domain/concurso.js";
import { DrizzleLoteRepository } from "../../infra/lote.repository.server.js";
import { GetConcursoUseCase } from "./getConcurso.useCase.js";

export const getConcursoInputSchema = z.object({ concursoId: z.uuid() });

/** The consulta of one concurso for an approved person, limited by the company's radius. */
export const getConcurso = createServerFn({ method: "GET" })
  .validator(getConcursoInputSchema)
  .handler(async ({ data }): Promise<ConcursoOutcome> => {
    const context = await approvedContext();

    return new GetConcursoUseCase({
      lotes: new DrizzleLoteRepository(context.database),
      places: PlaceCatalogue.caop2025(),
    }).execute({ company: context.company, now: new Date() }, data.concursoId);
  });
