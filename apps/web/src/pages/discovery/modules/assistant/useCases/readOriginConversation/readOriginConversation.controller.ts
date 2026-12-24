import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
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
import { validInput } from "../../../../../../shared/api/validInput.js";

/** What the page gets: the header the origin verified, or the reason the origin gave none. */
export type ReadOriginConversationOutputDto =
  | { readonly outcome: "read"; readonly conversation: OriginConversationHeader }
  | {
      readonly outcome: "refused";
      readonly reason: "notConfigured" | "unauthorized" | "notFound" | "unavailable";
    };

const refused = (
  reason: Extract<ReadOriginConversationOutputDto, { outcome: "refused" }>["reason"],
): ReadOriginConversationOutputDto => ({ outcome: "refused", reason });

/** The person's own conversation, read through the assistant origin. A person with no session gets 401. */
export const readOriginConversation = createServerFn({ method: "GET" })
  .validator(validInput(readOriginConversationInputSchema))
  .handler(async ({ data }): Promise<ReadOriginConversationOutputDto> => {
    const runtime = getRuntime();
    const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

    if (!context.isOk) throw accessRefusalResponse(context.error);

    const result = await createServices(context.value.database, ENV).readOriginConversation.execute(
      {
        company: context.value.company,
        actor: { kind: "person", userId: context.value.user.id },
        now: new Date(),
        sessionId: context.value.sessionId,
      },
      data,
    );

    // A refusal sets its HTTP status and returns its typed body, so the query resolves and does not retry.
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
