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
import { httpError } from "../../infra/incoming/http/httpError.js";
import { contextItemRefusalResponse } from "../../infra/incoming/http/contextItemResponse.js";
import { commentInputSchema, type CommentInputDto } from "../commentInput.js";

export type CommentOutputDto = { readonly commentId: string };

/** The person comments lotes or places into their unsent context; nothing reaches the assistant. */
export const comment = createServerFn({ method: "POST" })
  .validator((raw: CommentInputDto) => raw)
  .handler(async ({ data }): Promise<CommentOutputDto> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = commentInputSchema.safeParse(data);

    if (!parsed.success) {
      throw httpError(
        HttpStatus.BadRequest,
        parsed.error.issues[0]?.message ?? "O comentário é inválido.",
      );
    }

    const result = await createServices(context.value.database, ENV).comment.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
    );

    return result.match({
      ok: (item) => ({ commentId: item.id }),
      err: (exception) => {
        throw contextItemRefusalResponse(exception);
      },
    });
  });
