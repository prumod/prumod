import { createCsrfMiddleware, createStart } from "@tanstack/react-start";
import { surfaceServerFunctionFailure } from "./shared/observability/serverFunctionFailure.js";

// Start refuses a server-function call from another site by default, but only while this file does
// not exist: with it, the protection is ours to register. The filter is Start's own default.
const refuseOtherSites = createCsrfMiddleware({
  filter: (context) => context.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [refuseOtherSites],
  functionMiddleware: [surfaceServerFunctionFailure],
}));
