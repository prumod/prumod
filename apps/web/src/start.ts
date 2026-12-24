import type { Log } from "@prumod/shared/log";
import { isNotFound } from "@tanstack/react-router";
import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { createAlertClient } from "./compositionRoot.server.js";
import { ENV } from "./env.server.js";
import {
  failureFields,
  isHttpRefusal,
  isInputRefusal,
  RequestFailed,
  requestIdOf,
  requestLog,
} from "./shared/observability/observability.js";

const csrf = createCsrfMiddleware({ filter: ({ handlerType }) => handlerType === "serverFn" });

const identifyRequest = createMiddleware().server(async ({ request, handlerType, next }) => {
  const result = await next({ context: { request } });

  if (handlerType === "serverFn") result.response.headers.set("X-Request-ID", requestIdOf(request));

  return result;
});

async function sendFailureAlert(log: Log) {
  try {
    await createAlertClient(ENV, log).send("server_request_failed");
  } catch {
    log.error("alert_send_failed", { alert: "server_request_failed" });
  }
}

const reportFailure = createMiddleware({ type: "function" })
  .middleware([identifyRequest])
  .server(async ({ next, context, serverFnMeta }) => {
    const started = performance.now();

    try {
      return await next();
    } catch (error) {
      if (
        error instanceof Response ||
        isNotFound(error) ||
        isHttpRefusal(error) ||
        isInputRefusal(error)
      )
        throw error;

      const log = requestLog(context.request);

      log.error("request_failed", {
        operation: serverFnMeta.name,
        durationMs: Math.round(performance.now() - started),
        ...failureFields(error),
      });

      await sendFailureAlert(log);

      throw new RequestFailed();
    }
  });

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, identifyRequest],
  functionMiddleware: [reportFailure],
}));
