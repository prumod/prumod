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

/** The person starts a new conversation: the old one is deleted, the unsent context stays. */
export const newConversation = createServerFn({ method: "POST" }).handler(
  async (): Promise<void> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).newConversation.execute({
      company: context.value.company,
      actor: { kind: "person", userId: context.value.user.id },
      now: new Date(),
    });

    return result.match({ ok: () => undefined, err: (error: never) => error });
  },
);
