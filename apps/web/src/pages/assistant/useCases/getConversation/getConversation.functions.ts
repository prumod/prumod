import { createServerFn } from "@tanstack/react-start";
import { ENV } from "../../../../env.server.js";
import { createAssistantServices } from "../../../../server/composition.server.js";
import { approvedContext } from "../../../../server/modules/access/context.server.js";
import type { ConversationView } from "../conversation.types.js";

export const getConversation = createServerFn({ method: "GET" }).handler(
  async (): Promise<ConversationView> => {
    const context = await approvedContext();
    const services = createAssistantServices(context.database, ENV);

    return services.getConversation.execute({
      company: context.company,
      actor: { kind: "person", userId: context.user.id },
      now: new Date(),
    });
  },
);
