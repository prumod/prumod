import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseStatus } from "@tanstack/react-start/server";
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
import type { OriginConversationHeader } from "../../domain/assistantOrigin.js";
import { readOriginConversationStatusOf } from "../../infra/incoming/http/refusalStatus.js";
import { readOriginConversationInputSchema } from "./readOriginConversation.schema.js";

export type ReadOriginConversationOutputDto =
  | { readonly outcome: "read"; readonly conversation: OriginConversationHeader }
  | {
      readonly outcome: "refused";
      readonly reason: "notConfigured" | "unauthorized" | "notFound" | "unavailable";
    };

const refused = (
  reason: Extract<ReadOriginConversationOutputDto, { outcome: "refused" }>["reason"],
): ReadOriginConversationOutputDto => ({ outcome: "refused", reason });

export const readOriginConversation = createServerFn({ method: "GET" })
  .validator(readOriginConversationInputSchema)
  .handler(async ({ data }): Promise<ReadOriginConversationOutputDto> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(
      context.value.database,
      ENV,
      getRequest(),
    ).readOriginConversation.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
        sessionId: context.value.sessionId,
      },
      data,
    );

    return result.match({
      ok: (conversation): ReadOriginConversationOutputDto => ({ outcome: "read", conversation }),
      err: (exception): ReadOriginConversationOutputDto => {
        setResponseStatus(readOriginConversationStatusOf(exception));

        return exception.match({
          OriginNotConfigured: () => refused("notConfigured"),
          OriginUnauthorized: () => refused("unauthorized"),
          OriginConversationNotFound: () => refused("notFound"),
          OriginUnavailable: () => refused("unavailable"),
        });
      },
    });
  });
