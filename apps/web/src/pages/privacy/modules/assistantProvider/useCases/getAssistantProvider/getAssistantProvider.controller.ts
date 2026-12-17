import { createServerFn } from "@tanstack/react-start";
import { assistantProviderOf } from "../../../../../../compositionRoot.server.js";
import { ENV } from "../../../../../../env.server.js";
import { readConfig } from "../../../../../../config.server.js";

/** Who answers the assistant on this stage; the privacy page names it. It holds no secret and needs no session. */
export const getAssistantProvider = createServerFn({ method: "GET" }).handler(async () => ({
  provider: assistantProviderOf(ENV),
  demoAssistant: readConfig(ENV).demoAssistant,
}));
