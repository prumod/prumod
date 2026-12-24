import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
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
import type {
  DiscoveryViewDto,
  Screen,
} from "../../../../../../shared/modules/discovery/discovery.js";
import type { ConversationMessageView } from "../../domain/conversation.js";
import { confirmChangesInputSchema, type ConfirmChangesInputDto } from "./confirmChanges.schema.js";
import { confirmChangesStatusOf } from "../../infra/incoming/http/refusalStatus.js";
import { enforceRateLimit } from "../../../../../../shared/api/rateLimit.server.js";

export type ConfirmChangesOutputDto = {
  readonly message: ConversationMessageView;
  readonly view: DiscoveryViewDto;
  readonly screen: Screen | null;
  readonly nextPosition: number;
  readonly summarizedThrough: number | null;
};

export const confirmChanges = createServerFn({ method: "POST" })
  .validator((raw: ConfirmChangesInputDto) => raw)
  .handler(async ({ data }): Promise<ConfirmChangesOutputDto> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    await enforceRateLimit(ENV, getRequest(), [
      { name: "assistant-confirm-ip", max: 10 },
      { name: "assistant-confirm-account", max: 20, identity: context.value.user.id },
    ]);

    const parsed = confirmChangesInputSchema.safeParse(data);

    if (!parsed.success) {
      throw httpError(
        HttpStatus.BadRequest,
        parsed.error.issues[0]?.message ?? "Resposta inválida.",
      );
    }

    const result = await createServices(
      context.value.database,
      ENV,
      getRequest(),
    ).confirmChanges.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
      getRequest().signal,
    );

    return result.match({
      ok: (reply) => reply,
      err: (exception) => {
        throw httpError(confirmChangesStatusOf(exception), exception.message);
      },
    });
  });
