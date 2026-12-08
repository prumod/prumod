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
import { HttpStatus, type HttpStatusCode } from "../../../../../../shared/api/httpStatus.js";
import { revertStatusOf } from "../../infra/incoming/http/refusalStatus.js";
import { revertInputSchema, type RevertInputDto } from "./revert.schema.js";
import type { RevertException, RevertOutputDto } from "./revert.useCase.js";

function httpError(status: HttpStatusCode, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** A refusal the page is told about: its status, and its message as the error. */
function refusal(exception: RevertException): never {
  throw httpError(revertStatusOf(exception), exception.message);
}

/** The person reverts the conversation to one of their messages; the reply is the text for the request field. */
export const revert = createServerFn({ method: "POST" })
  .validator((raw: RevertInputDto) => raw)
  .handler(async ({ data }): Promise<RevertOutputDto> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = revertInputSchema.safeParse(data);

    if (!parsed.success)
      throw httpError(HttpStatus.BadRequest, "Escolha uma mensagem da conversa.");

    const result = await createServices(context.value.database, ENV).revert.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
    );

    return result.match({
      ok: (reply) => reply,
      err: (exception) => exception.match({ ConversationPositionConflict: refusal }),
    });
  });
