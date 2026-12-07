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
import {
  deleteContextItemInputSchema,
  type DeleteContextItemInputDto,
} from "./deleteContextItem.schema.js";

/** The person deletes one of their unsent comments. */
export const deleteContextItem = createServerFn({ method: "POST" })
  .validator((raw: DeleteContextItemInputDto) => raw)
  .handler(async ({ data }): Promise<void> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = deleteContextItemInputSchema.safeParse(data);

    if (!parsed.success) {
      throw Response.json(
        { error: "O comentário é inválido." },
        { status: HttpStatus.BadRequest, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await createServices(context.value.database, ENV).deleteContextItem.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
    );

    return result.match({
      ok: () => undefined,
      err: (exception) => {
        throw contextItemRefusalResponse(exception);
      },
    });
  });
