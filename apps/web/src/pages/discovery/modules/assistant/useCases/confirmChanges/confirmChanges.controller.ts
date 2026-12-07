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
import type { ConversationMessageView } from "../../domain/conversation.js";
import { confirmChangesInputSchema, type ConfirmChangesInputDto } from "./confirmChanges.schema.js";
import { confirmChangesStatus } from "./confirmChangesStatus.js";

export type ConfirmChangesOutputDto = {
  readonly message: ConversationMessageView;
  readonly nextPosition: number;
  readonly summarizedThrough: number | null;
};

/** The person's answers to the pending data changes of the last message; the request then continues. */
function refusal(status: number, error: string) {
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
        { status: 400, headers: { "Cache-Control": "no-store" } },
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
      err: (exception) =>
        exception.match({
          ChangeNotPending: (e) => {
            throw refusal(confirmChangesStatus.ChangeNotPending, e.message);
          },
          ConversationPositionConflict: (e) => {
            throw refusal(confirmChangesStatus.ConversationPositionConflict, e.message);
          },
        }),
    });
  });
