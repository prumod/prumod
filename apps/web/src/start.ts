import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { ENV } from "./env.server.js";
import { fetchWithin, SERVER_FUNCTION_TIMEOUT_MS } from "./shared/api/serverFunction.js";
import { unexpectedFailure } from "./shared/observability/observability.js";

// With this file present, TanStack Start no longer adds its own CSRF middleware: without this one,
// another site could call the server functions with the person's session.
const refuseOtherSites = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" });

/**
 * Covers what fails around a server function: an unknown function, one whose file does not load,
 * unreadable input or a result that cannot be sent. Start would answer these with the error's text.
 */
const reportEscapedErrors = createMiddleware().server<{ calledByBrowser: boolean }>(
  async ({ next, handlerType, request }) => {
    const calledByBrowser = handlerType === "serverFn";

    if (!calledByBrowser) return next({ context: { calledByBrowser } });

    const failed = { operation: "server_function", revision: ENV.GIT_SHA ?? "local" };
    const started = performance.now();

    try {
      const result = await next({ context: { calledByBrowser } });

      // Start turns most of these errors into its own 500. One that was reported has an id already.
      if (result.response.status === 500 && !result.response.headers.has("X-Request-ID"))
        throw unexpectedFailure(undefined, { ...failed, started });

      return result;
    } catch (error) {
      // A refusal passes unchanged; an aborted request is a person who left, not a failure.
      if (error instanceof Response || request.signal.aborted) throw error;

      throw unexpectedFailure(error, { ...failed, started });
    }
  },
);

/** Reports what a server function throws. A refusal is a thrown Response and passes unchanged. */
const reportUnexpectedErrors = createMiddleware({ type: "function" })
  .middleware([reportEscapedErrors])
  .server(async ({ next, serverFnMeta, context }) => {
    const started = performance.now();

    try {
      return await next();
    } catch (error) {
      if (error instanceof Response) throw error;

      const answer = unexpectedFailure(error, {
        operation: serverFnMeta.name,
        revision: ENV.GIT_SHA ?? "local",
        started,
      });

      // A page that calls the function while the server renders it needs an Error: the router cannot
      // send a Response to the browser, and would answer with JSON in place of the page.
      throw context?.calledByBrowser ? answer : new Error("Request failed.");
    }
  });

export const startInstance = createStart(() => ({
  requestMiddleware: [refuseOtherSites, reportEscapedErrors],
  functionMiddleware: [reportUnexpectedErrors],
  serverFns: { fetch: fetchWithin(SERVER_FUNCTION_TIMEOUT_MS) },
}));
