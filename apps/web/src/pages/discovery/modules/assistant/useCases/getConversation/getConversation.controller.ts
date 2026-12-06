import { createServerFn } from "@tanstack/react-start";
import { ENV } from "../../../../../../env.server.js";
import {
  createServices,
  requestApprovedContext,
} from "../../../../../../compositionRoot.server.js";
import { accessRefusalResponse } from "../../../../../../shared/modules/access/access.server.js";
import type { ConversationView } from "../../domain/conversation.js";

export const getConversation = createServerFn({ method: "GET" }).handler(
  async (): Promise<ConversationView> => {
    const context = await requestApprovedContext();

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const services = createServices(context.value.database, ENV);

    return services.getConversation.execute({
      company: context.value.company,
      actor: { kind: "person", userId: context.value.user.id },
      now: new Date(),
    });
  },
);
