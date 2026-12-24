import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { accessRefusalResponse, approvedContext } from "../../../access/access.server.js";
import type { ConcursoOutcome } from "../../domain/concurso.js";
import { consultaStatusOf } from "../../infra/incoming/http/refusalStatus.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ENV } from "../../../../../env.server.js";
import { getConcursoInputSchema } from "./getConcurso.schema.js";
import { validInput } from "../../../../api/validInput.js";

/** The consulta of one concurso for an approved person, limited by the company's radius. */
export const getConcurso = createServerFn({ method: "GET" })
  .validator(validInput(getConcursoInputSchema))
  .handler(async ({ data }): Promise<ConcursoOutcome> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).getConcurso.execute(
      { company: context.value.company, now: new Date() },
      data.concursoId,
    );

    // A refusal sets its HTTP status and returns its typed body. The page branches on outcome, so
    // the query resolves with the refusal rather than failing and retrying.
    return result.match({
      ok: (concurso): ConcursoOutcome => ({ outcome: "shown", concurso }),
      err: (exception): ConcursoOutcome => {
        setResponseStatus(consultaStatusOf(exception));

        return exception.match({
          ConcursoNotFound: (e): ConcursoOutcome => ({
            outcome: "refused",
            reason: "notFound",
            radiusKm: e.radiusKm,
          }),
          ConcursoOutsideRadius: (e): ConcursoOutcome => ({
            outcome: "refused",
            reason: "outsideRadius",
            radiusKm: e.radiusKm,
          }),
        });
      },
    });
  });
