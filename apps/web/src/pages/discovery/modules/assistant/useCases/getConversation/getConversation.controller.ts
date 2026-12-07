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
import type { ConversationView } from "../../domain/conversation.js";

export const getConversation = createServerFn({ method: "GET" }).handler(
  async (): Promise<ConversationView> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const services = createServices(context.value.database, ENV);

    const result = await services.getConversation.execute({
      company: context.value.company,
      actor: { kind: "person", userId: context.value.user.id },
      now: new Date(),
    });

    return result.match({ ok: (view) => view, err: (error: never) => error });
  },
);
