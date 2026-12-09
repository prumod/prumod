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

/** The person clears everything they prepared and have not sent. */
export const clearUnsentContext = createServerFn({ method: "POST" }).handler(
  async (): Promise<void> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).clearUnsentContext.execute({
      company: context.value.company,
      actor: { kind: "person", userId: context.value.user.id },
      now: new Date(),
    });

    return result.match({ ok: () => undefined, err: (error: never) => error });
  },
);
