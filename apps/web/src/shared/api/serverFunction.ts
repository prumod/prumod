import type { CustomFetch } from "@tanstack/react-start";
import { createMiddleware } from "@tanstack/react-start";
import type { z } from "zod";
import { HttpStatus } from "./httpStatus.js";

/** How long the browser waits for a server function: well above the server's limit for one query. */
export const SERVER_FUNCTION_TIMEOUT_MS = 30_000;

/**
 * The same for a function that waits for the model: a summary and a run take up to 150 s, and
 * 180 s is as long as such a request holds the conversation (REQUEST_CLAIM_MS).
 */
const MODEL_FUNCTION_TIMEOUT_MS = 180_000;

/**
 * A fetch that fails when it has no whole answer after `ms`. It never sends the call again, and a
 * write that it stopped waiting for may still have been stored.
 */
export function fetchWithin(ms: number): CustomFetch {
  return (input, init) => {
    const timeout = AbortSignal.timeout(ms);

    return fetch(input, {
      ...init,
      signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
  };
}

/** What to tell the person when a save fails: after a timeout, nobody knows whether it was stored. */
export function saveFailureText(error: Error | Response, otherwise: string) {
  return error instanceof Error && error.name === "TimeoutError"
    ? "O servidor não respondeu a tempo. Recarregue a página para ver se a alteração ficou guardada."
    : otherwise;
}

/** For the server functions that wait for the model: the browser waits longer for them. */
export const waitsForModel = createMiddleware({ type: "function" }).client(({ next }) =>
  next({ fetch: fetchWithin(MODEL_FUNCTION_TIMEOUT_MS) }),
);

/**
 * A server function's validator that answers 400 to input `schema` refuses. Given the schema
 * itself, TanStack Start throws a plain error, which would read as an unexpected failure.
 */
export function inputOf<Schema extends z.ZodType>(schema: Schema) {
  return (raw: z.input<Schema>): z.output<Schema> => {
    const parsed = schema.safeParse(raw);

    if (parsed.success) return parsed.data;

    throw Response.json(
      { error: "Pedido inválido." },
      { status: HttpStatus.BadRequest, headers: { "Cache-Control": "no-store" } },
    );
  };
}
