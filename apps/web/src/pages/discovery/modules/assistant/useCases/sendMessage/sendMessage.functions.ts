import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { ENV } from "../../../../../../env.server.js";
import { createAssistantServices } from "../../../../../../composition.server.js";
import { approvedContext } from "../../../../../../shared/modules/access/access.server.js";
import type { ConversationMessageView } from "../../domain/conversation.types.js";
import { sendMessageInputSchema, type SendMessageInput } from "./sendMessage.schema.js";

export type SendMessageResponse =
  | {
      readonly kind: "replied";
      readonly message: ConversationMessageView;
      readonly nextPosition: number;
      readonly summarizedThrough: number | null;
    }
  | {
      readonly kind: "refused";
      readonly reason: "dailyLimit" | "tooLarge";
      readonly message: string;
    }
  | {
      readonly kind: "unavailable";
      readonly message: string;
    };

function httpError(status: 400 | 409, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export const sendMessage = createServerFn({ method: "POST" })
  .validator((raw: SendMessageInput) => raw)
  .handler(async ({ data }): Promise<SendMessageResponse> => {
    const context = await approvedContext({ write: true });
    const parsed = sendMessageInputSchema.safeParse(data);

    if (!parsed.success) {
      throw httpError(400, parsed.error.issues[0]?.message ?? "Escreva um pedido antes de enviar.");
    }

    const request = getRequest();
    const services = createAssistantServices(context.database, ENV);

    const result = await services.sendMessage.execute(
      {
        company: context.company,
        actor: { kind: "person", userId: context.user.id },
        now: new Date(),
      },
      parsed.data,
      request.signal,
    );

    if (result.kind === "refused") {
      if (result.reason === "invalidInput") throw httpError(400, result.message);

      return { kind: "refused", reason: result.reason, message: result.message };
    }

    if (result.kind === "conflict") {
      throw httpError(409, result.message);
    }

    if (result.kind === "aborted") {
      return { kind: "unavailable", message: "Pedido cancelado." };
    }

    return result;
  });
