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
import type { AssistantMode } from "../../domain/assistantMode.js";
import {
  setAssistantModeInputSchema,
  type SetAssistantModeInputDto,
} from "./setAssistantMode.schema.js";

/** What the person chose in «Opções» for the assistant's data changes. */
export const setAssistantMode = createServerFn({ method: "POST" })
  .validator((raw: SetAssistantModeInputDto) => raw)
  .handler(async ({ data }): Promise<AssistantMode> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = setAssistantModeInputSchema.safeParse(data);

    if (!parsed.success) {
      throw Response.json(
        { error: parsed.error.issues[0]?.message ?? "Modo inválido." },
        { status: HttpStatus.BadRequest, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await createServices(context.value.database, ENV).setAssistantMode.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
    );

    return result.match({ ok: (mode) => mode, err: (error: never) => error });
  });
