import { createServerFn } from "@tanstack/react-start";
import { assistantProviderOf } from "../../../../../../compositionRoot.server.js";
import { ENV } from "../../../../../../env.server.js";
import type { AssistantProvider } from "../../assistantProvider.js";

/** Who answers the assistant on this stage; the privacy page names it. It holds no secret and needs no session. */
export const getAssistantProvider = createServerFn({ method: "GET" }).handler(
  async (): Promise<AssistantProvider> => assistantProviderOf(ENV),
);
