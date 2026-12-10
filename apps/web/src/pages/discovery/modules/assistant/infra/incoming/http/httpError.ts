import type { HttpStatusCode } from "../../../../../../../shared/api/httpStatus.js";

/**
 * The HTTP answer to a refusal the page handles as a failure: the status and `{ error }`, the
 * sentence the person reads. No cache keeps it, because it is one person's answer.
 */
export function httpError(status: HttpStatusCode, error: string): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}
