import { secondsUntilNextLisbonDay } from "@prumod/shared/lisbon";
import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { ENV } from "../../../../../../env.server.js";
import {
  createAccessContextRepositories,
  createServices,
} from "../../../../../../compositionRoot.server.js";
import { getRuntime } from "../../../../../../runtime.server.js";
import {
  accessRefusalResponse,
  approvedContext,
  OriginNotAllowed,
  StageReadOnly,
} from "../../../../../../shared/modules/access/access.server.js";
import type {
  DiscoveryViewDto,
  Screen,
} from "../../../../../../shared/modules/discovery/discovery.js";
import { httpError } from "../../infra/incoming/http/httpError.js";
import type { ConversationMessageView } from "../../domain/conversation.js";
import { contextItemRefusalResponse } from "../../infra/incoming/http/contextItemResponse.js";
import { sendMessageStatusOf } from "../../infra/incoming/http/refusalStatus.js";
import {
  isStandaloneQuestion,
  parseSendMessageInput,
  type SendMessageWireBody,
} from "./sendMessage.schema.js";
import { InvalidMessageInput, type SendMessageException } from "./sendMessage.useCase.js";
import { enforceRateLimit } from "../../../../../../shared/api/rateLimit.server.js";

export type SendMessageOutputDto =
  | {
      readonly kind: "replied";
      readonly message: ConversationMessageView;
      readonly view: DiscoveryViewDto;
      readonly screen: Screen | null;
      readonly nextPosition: number;
      readonly summarizedThrough: number | null;
      /** Whether this request settled an earlier change, so the data the page shows may have changed. */
      readonly changedData: boolean;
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

/** A refusal the person is told about: its status, and its typed body as the reply. */
function answered(
  exception: SendMessageException,
  body: SendMessageOutputDto,
): SendMessageOutputDto {
  setResponseStatus(sendMessageStatusOf(exception));

  return body;
}

export const sendMessage = createServerFn({ method: "POST" })
  .validator((raw: SendMessageWireBody) => raw)
  .handler(async ({ data }): Promise<SendMessageOutputDto> => {
    const runtime = getRuntime();
    const request = getRequest();
    const standalone = runtime.config.demoAssistant;

    // The demo POST is a read, but must still come from the same origin as an ordinary send.
    if (standalone && request.headers.get("origin") !== runtime.config.origin)
      throw accessRefusalResponse(new OriginNotAllowed());

    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db), {
      write: !standalone,
    });

    if (!context.isOk) throw accessRefusalResponse(context.error);

    await enforceRateLimit(ENV, request, [
      { name: "assistant-send-ip", max: 10 },
      { name: "assistant-send-account", max: 20, identity: context.value.user.id },
    ]);

    const parsed = parseSendMessageInput(data);

    if (standalone && !parsed.success) throw accessRefusalResponse(new StageReadOnly());

    if (!parsed.success) {
      const invalid = new InvalidMessageInput(
        parsed.error.issues[0]?.message ?? "Escreva um pedido antes de enviar.",
      );

      throw httpError(sendMessageStatusOf(invalid), invalid.message);
    }

    const input = parsed.data;

    if (standalone && !isStandaloneQuestion(input))
      throw accessRefusalResponse(new StageReadOnly());

    const { sendMessage: send } = createServices(context.value.database, ENV, request);

    const actorContext = {
      company: context.value.company,
      actor: { kind: "person" as const, userId: context.value.user.id },
      now: new Date(),
    };

    const result = standalone
      ? await send.answerOnce(actorContext, input, request.signal)
      : await send.execute(actorContext, input, request.signal);

    return result.match({
      ok: (reply): SendMessageOutputDto => ({ kind: "replied", ...reply }),
      err: (exception) =>
        exception.match({
          InvalidMessageInput: (e): SendMessageOutputDto => {
            throw httpError(sendMessageStatusOf(e), e.message);
          },
          ConversationPositionConflict: (e): SendMessageOutputDto => {
            throw httpError(sendMessageStatusOf(e), e.message);
          },
          DailyRequestLimitReached: (e) => {
            // The count starts again when the Lisbon day does.
            setResponseHeader("Retry-After", String(secondsUntilNextLisbonDay(actorContext.now)));

            return answered(e, { kind: "refused", reason: "dailyLimit", message: e.message });
          },
          ConversationTooLarge: (e) =>
            answered(e, { kind: "refused", reason: "tooLarge", message: e.message }),
          AssistantUnavailable: (e) => answered(e, { kind: "unavailable", message: e.message }),
          RequestAborted: (e) => answered(e, { kind: "unavailable", message: e.message }),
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
