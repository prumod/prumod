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
import type { ContextView } from "../../domain/contextView.js";

/** The person's unsent comments and the marks they put on lotes and places. */
export const getContext = createServerFn({ method: "GET" }).handler(
  async (): Promise<ContextView> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).getContext.execute({
      company: context.value.company,
      actor: { kind: "person", userId: context.value.user.id },
      now: new Date(),
    });

    return result.match({ ok: (view) => view, err: (error: never) => error });
  },
);
