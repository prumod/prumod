import { createServerFn } from "@tanstack/react-start";
import { assistantProviderOf } from "../../../../../../compositionRoot.server.js";
import { ENV } from "../../../../../../env.server.js";
import { readConfig } from "../../../../../../config.server.js";

export const getAssistantProvider = createServerFn({ method: "GET" }).handler(async () => ({
  provider: assistantProviderOf(ENV),
  demoAssistant: readConfig(ENV).demoAssistant,
}));
