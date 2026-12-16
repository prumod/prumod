import { createServerFn } from "@tanstack/react-start";
import type { AccessStatus } from "../../access.js";
import { accessRefusalResponse, signedInContext } from "../../access.server.js";
import { createAccessRepository } from "../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../runtime.server.js";
import { GetMyAccessUseCase } from "./getMyAccess.useCase.js";

export type MyAccessOutputDto = {
  userId: string;
  status: AccessStatus;
  administrator: boolean;
  name: string;
  email: string;
};

export const getMyAccess = createServerFn({ method: "POST" }).handler(
  async (): Promise<MyAccessOutputDto> => {
    const runtime = getRuntime();

    const context = await signedInContext(runtime, createAccessRepository(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await new GetMyAccessUseCase({
      repository: context.value.repository,
      bootstrapEmail: context.value.bootstrapEmail,
      readOnly: runtime.config.readOnly,
    }).execute(context.value.user);

    return result.match({
      ok: (access): MyAccessOutputDto => ({
        userId: context.value.user.id,
        status: access.status,
        administrator: access.administrator,
        name: context.value.user.name,
        email: context.value.user.email,
      }),
      err: (error: never) => error,
    });
  },
);
