import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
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
import type {
  DiscoveryViewDto,
  Screen,
} from "../../../../../../shared/modules/discovery/discovery.js";
import type { ConversationMessageView } from "../../domain/conversation.js";
import { sendMessageInputSchema, type SendMessageInputDto } from "./sendMessage.schema.js";
import type { SendMessageException } from "./sendMessage.useCase.js";

export type SendMessageOutputDto =
  | {
      readonly kind: "replied";
      readonly message: ConversationMessageView;
      readonly view: DiscoveryViewDto;
      readonly screen: Screen | null;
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

const mapFailure: Record<SendMessageException["_tag"], (message: string) => SendMessageOutputDto> =
  {
    InvalidMessageInput: (message) => {
      throw httpError(400, message);
    },
    ConversationPositionConflict: (message) => {
      throw httpError(409, message);
    },
    DailyRequestLimitReached: (message) => ({ kind: "refused", reason: "dailyLimit", message }),
    ConversationTooLarge: (message) => ({ kind: "refused", reason: "tooLarge", message }),
    AssistantUnavailable: (message) => ({ kind: "unavailable", message }),
    RequestAborted: (message) => ({ kind: "unavailable", message }),
  };

export const sendMessage = createServerFn({ method: "POST" })
  .validator((raw: SendMessageInputDto) => raw)
  .handler(async ({ data }): Promise<SendMessageOutputDto> => {
    const runtime = getRuntime();

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: true,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const parsed = sendMessageInputSchema.safeParse(data);

    if (!parsed.success) {
      throw httpError(400, parsed.error.issues[0]?.message ?? "Escreva um pedido antes de enviar.");
    }

    const request = getRequest();
    const services = createServices(context.value.database, ENV, request);

    const result = await services.sendMessage.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
      },
      parsed.data,
      request.signal,
    );

    if (result.isOk) {
      return { kind: "replied", ...result.value };
    }

    return mapFailure[result.error._tag](result.error.message);
  });
