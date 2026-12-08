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
import { HttpStatus, type HttpStatusCode } from "../../../../../../shared/api/httpStatus.js";
import type {
  DiscoveryViewDto,
  Screen,
} from "../../../../../../shared/modules/discovery/discovery.js";
import type { ConversationMessageView } from "../../domain/conversation.js";
import { confirmChangesInputSchema, type ConfirmChangesInputDto } from "./confirmChanges.schema.js";
import { confirmChangesStatusOf } from "../../infra/incoming/http/refusalStatus.js";

export type ConfirmChangesOutputDto = {
  readonly message: ConversationMessageView;
  /** The view after the resumed run's view actions: the browser applies it unless the person changed theirs meanwhile. */
  readonly view: DiscoveryViewDto;
  /** The screen the resumed run opened, if it did. */
  readonly screen: Screen | null;
  readonly nextPosition: number;
  readonly summarizedThrough: number | null;
};

/** The person's answers to the pending data changes of the last message; the request then continues. */
function refusal(status: HttpStatusCode, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export const confirmChanges = createServerFn({ method: "POST" })
  .validator((raw: ConfirmChangesInputDto) => raw)
  .handler(async ({ data }): Promise<ConfirmChangesOutputDto> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = confirmChangesInputSchema.safeParse(data);

    if (!parsed.success) {
      throw Response.json(
        { error: parsed.error.issues[0]?.message ?? "Resposta inválida." },
        { status: HttpStatus.BadRequest, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await createServices(context.value.database, ENV).confirmChanges.execute(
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
        throw refusal(confirmChangesStatusOf(exception), exception.message);
      },
    });
  });
