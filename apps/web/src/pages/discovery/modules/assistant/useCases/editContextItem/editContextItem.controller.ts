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
  editContextItemInputSchema,
  type EditContextItemInputDto,
} from "./editContextItem.schema.js";

/** The person changes the text of one of their unsent comments. */
export const editContextItem = createServerFn({ method: "POST" })
  .validator((raw: EditContextItemInputDto) => raw)
  .handler(async ({ data }): Promise<void> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = editContextItemInputSchema.safeParse(data);

    if (!parsed.success) {
      throw Response.json(
        { error: parsed.error.issues[0]?.message ?? "O comentário é inválido." },
        { status: HttpStatus.BadRequest, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await createServices(context.value.database, ENV).editContextItem.execute(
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
