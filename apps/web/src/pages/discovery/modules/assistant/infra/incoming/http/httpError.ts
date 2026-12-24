import type { HttpStatusCode } from "../../../../../../../shared/api/httpStatus.js";

export function httpError(status: HttpStatusCode, error: string): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}
