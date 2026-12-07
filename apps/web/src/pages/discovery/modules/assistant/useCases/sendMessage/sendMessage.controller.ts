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
import { contextItemRefusalResponse } from "../contextItemResponse.js";
import { sendMessageInputSchema, type SendMessageInputDto } from "./sendMessage.schema.js";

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

    return result.match({
      ok: (reply): SendMessageOutputDto => ({ kind: "replied", ...reply }),
      err: (exception) =>
        exception.match({
          InvalidMessageInput: (e): SendMessageOutputDto => {
            throw httpError(400, e.message);
          },
          ConversationPositionConflict: (e): SendMessageOutputDto => {
            throw httpError(409, e.message);
          },
          DailyRequestLimitReached: (e): SendMessageOutputDto => ({
            kind: "refused",
            reason: "dailyLimit",
            message: e.message,
          }),
          ConversationTooLarge: (e): SendMessageOutputDto => ({
            kind: "refused",
            reason: "tooLarge",
            message: e.message,
          }),
          AssistantUnavailable: (e): SendMessageOutputDto => ({
            kind: "unavailable",
            message: e.message,
          }),
          RequestAborted: (e): SendMessageOutputDto => ({
            kind: "unavailable",
            message: e.message,
          }),
          // A comment message («Enviar ao assistente») refused as the comment itself would be.
          InvalidContextText: (e): SendMessageOutputDto => {
            throw contextItemRefusalResponse(e);
          },
          CommentTargetNotFound: (e): SendMessageOutputDto => {
            throw contextItemRefusalResponse(e);
          },
          CommentTargetOutsideRadius: (e): SendMessageOutputDto => {
            throw contextItemRefusalResponse(e);
          },
        }),
    });
  });
