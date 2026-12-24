import { createMiddleware, createStart } from "@tanstack/react-start";
import { createAlertClient } from "./compositionRoot.server.js";
import { ENV } from "./env.server.js";
import { handleRequest } from "./shared/observability/observability.js";

const serverFunctionObservability = createMiddleware().server(
  async ({ handlerType, next, serverFnMeta }) => {
    if (handlerType !== "serverFn") return next();

    return handleRequest(
      serverFnMeta?.name ?? "server_function",
      ENV.GIT_SHA ?? "local",
      async () => (await next()).response,
      { onFailure: () => createAlertClient(ENV).send("server_request_failed") },
    );
  },
);

export const startInstance = createStart(() => ({
  requestMiddleware: [serverFunctionObservability],
}));
