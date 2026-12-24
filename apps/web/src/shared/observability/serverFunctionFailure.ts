import { createMiddleware } from "@tanstack/react-start";
import { HttpStatus } from "../api/httpStatus.js";
import { logRequestFailure } from "./observability.js";

/**
 * Wraps every server function. Start alone answers an unexpected error with 200, logs nothing and
 * sends the error's message to the browser, which for a database error is the SQL and its
 * parameters. Here it is logged without its content and answered with 500. The body has no `error`
 * sentence, so each page shows its own for the action that failed. A thrown `Response` is a refusal
 * the controller chose, so it passes unchanged.
 *
 * `start.ts` is also client code, so this file cannot import the server environment: the log has no
 * `revision`.
 */
export const surfaceServerFunctionFailure = createMiddleware({ type: "function" }).server(
  async ({ next, serverFnMeta }) => {
    const started = performance.now();

    try {
      return await next();
    } catch (error) {
      if (error instanceof Response) throw error;

      const requestId = crypto.randomUUID();

      logRequestFailure({ operation: serverFnMeta.name, requestId }, started, error);

      throw Response.json(
        { requestId },
        {
          status: HttpStatus.InternalServerError,
          headers: { "Cache-Control": "no-store", "X-Request-ID": requestId },
        },
      );
    }
  },
);
