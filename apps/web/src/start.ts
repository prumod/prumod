import { isNotFound } from "@tanstack/react-router";
import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import {
  failureFields,
  isHttpRefusal,
  isInputRefusal,
  RequestFailed,
  requestIdOf,
  requestLog,
} from "./shared/observability/observability.js";

/**
 * Start protects server functions from cross-site requests by default only while the app has no
 * start instance; with this one, the protection is the app's to register.
 */
const csrf = createCsrfMiddleware({ filter: ({ handlerType }) => handlerType === "serverFn" });

/** Answers a server function's call with the id its log lines carry, as `handleRequest` does. */
const identifyRequest = createMiddleware().server(async ({ request, handlerType, next }) => {
  const result = await next({ context: { request } });

  if (handlerType === "serverFn") result.response.headers.set("X-Request-ID", requestIdOf(request));

  return result;
});

/**
 * Reports a server function's unexpected failure as one content-free `request_failed` line and
 * sends the browser `RequestFailed` in its place. Without this, Start logs nothing and sends the
 * raw error to the browser, and a failed query's message can hold its SQL and parameters. A refusal
 * (a thrown `Response`, a 4xx, input the validator rejects) goes on as it is, with no line.
 */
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

      requestLog(context.request).error("request_failed", {
        operation: serverFnMeta.name,
        durationMs: Math.round(performance.now() - started),
        ...failureFields(error),
      });

      throw new RequestFailed();
    }
  });

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, identifyRequest],
  functionMiddleware: [reportFailure],
}));
