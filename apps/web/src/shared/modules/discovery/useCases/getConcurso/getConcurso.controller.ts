import { createServerFn } from "@tanstack/react-start";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import type { ConcursoOutcome } from "../../domain/concurso.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ENV } from "../../../../../env.server.js";
import { getConcursoInputSchema } from "./getConcurso.schema.js";

/** The consulta of one concurso for an approved person, limited by the company's radius. */
export const getConcurso = createServerFn({ method: "GET" })
  .validator(getConcursoInputSchema)
  .handler(async ({ data }): Promise<ConcursoOutcome> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    return createServices(context.value.database, ENV).getConcurso.execute(
      { company: context.value.company, now: new Date() },
      data.concursoId,
    );
  });
