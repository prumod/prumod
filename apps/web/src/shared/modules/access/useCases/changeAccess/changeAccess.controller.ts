import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { accessRefusalResponse, approvedContext } from "../../access.server.js";
import { createAccessContextRepositories } from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ChangeAccessUseCase, type ChangeAccessRefusal } from "./changeAccess.useCase.js";

const ChangeAccessInput = z.object({
  userId: z.string().min(1).max(255),
  action: z.enum(["approve", "revoke"]),
});

const statusByRefusal: Record<ChangeAccessRefusal["_tag"], 403 | 404> = {
  PersonNotFound: 404,
  CannotChangeOwnAccess: 403,
  AdministratorRequired: 403,
};

function refused(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export const changeAccess = createServerFn({ method: "POST" })
  .validator(ChangeAccessInput)
  .handler(async ({ data }) => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
      administrator: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const changed = await new ChangeAccessUseCase({
      repository: context.value.repository,
      actor: context.value.access,
    }).execute(data);

    if (!changed.isOk) {
      throw refused(statusByRefusal[changed.error._tag], changed.error.message);
    }

    return { userId: changed.value.userId, status: changed.value.status };
  });
