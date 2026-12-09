import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { accessRefusalResponse, approvedContext } from "../../access.server.js";
import { createAccessContextRepositories } from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { ChangeAccessUseCase } from "./changeAccess.useCase.js";

const ChangeAccessInput = z.object({
  userId: z.string().min(1).max(255),
  action: z.enum(["approve", "revoke"]),
});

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

    const result = await new ChangeAccessUseCase({
      repository: context.value.repository,
      actor: context.value.access,
    }).execute(data);

    return result.match({
      ok: (changed) => ({ userId: changed.userId, status: changed.status }),
      err: (exception) =>
        exception.match({
          PersonNotFound: (e) => {
            throw refused(404, e.message);
          },
          CannotChangeOwnAccess: (e) => {
            throw refused(403, e.message);
          },
          AdministratorRequired: (e) => {
            throw refused(403, e.message);
          },
        }),
    });
  });
