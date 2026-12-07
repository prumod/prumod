import { createServerFn } from "@tanstack/react-start";
import { ENV } from "../../../../../../env.server.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../../runtime.server.js";
import {
  accessRefusalResponse,
  approvedContext,
} from "../../../../../../shared/modules/access/access.server.js";
import { HttpStatus } from "../../../../../../shared/api/httpStatus.js";
import { contextItemRefusalResponse } from "../../infra/incoming/http/contextItemResponse.js";
import { citeInputSchema, type CiteInputDto } from "./cite.schema.js";

export type CiteOutputDto = { readonly citationId: string };

function invalidInput(message: string) {
  return Response.json(
    { error: message },
    { status: HttpStatus.BadRequest, headers: { "Cache-Control": "no-store" } },
  );
}

/** The person cites an excerpt of a concurso into their unsent context; nothing reaches the assistant. */
export const cite = createServerFn({ method: "POST" })
  .validator((raw: CiteInputDto) => raw)
  .handler(async ({ data }): Promise<CiteOutputDto> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = citeInputSchema.safeParse(data);

    if (!parsed.success) {
      throw invalidInput(parsed.error.issues[0]?.message ?? "A citação é inválida.");
    }

    const result = await createServices(context.value.database, ENV).cite.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
    );

    return result.match({
      ok: (item) => ({ citationId: item.id }),
      err: (exception) => {
        throw contextItemRefusalResponse(exception);
      },
    });
  });
