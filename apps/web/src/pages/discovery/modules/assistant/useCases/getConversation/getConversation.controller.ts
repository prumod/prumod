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

type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue | undefined };

const getConversationAsJson = createServerFn({ method: "GET" }).handler(async () => {
  const runtime = getRuntime();
  const context = await approvedContext(runtime, createAccessContextRepositories(runtime.db));

  if (!context.isOk) throw accessRefusalResponse(context.error);

  const services = createServices(context.value.database, ENV);

  const result = await services.getConversation.execute({
    company: context.value.company,
    actor: { kind: "person", userId: context.value.user.id },
    now: new Date(),
  });

  const view: ConversationView = result.match({
    ok: (value) => value,
    err: (error: never) => error,
  });

  return Response.json(view satisfies JsonValue);
});

export async function fetchGetConversation(): Promise<ConversationView> {
  const response = await getConversationAsJson();

  return response.json();
}
