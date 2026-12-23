import { createHash } from "node:crypto";
import type { Database } from "@prumod/db";
import { describeError, type Log } from "@prumod/shared/log";
import { verifyAssertion } from "../assertion/verifyAssertion.ts";
import type { AssistantConfig } from "../config/loadConfig.ts";
import { readOwnedConversation } from "../database/assistantReads.ts";

export const assertionHeader = "x-assistant-assertion";

const requestIdHeader = "x-request-id";

export type HandlerDeps = {
  readonly now: () => Date;
  readonly db: Database;
  readonly log: Log;
};

type Refusal = "unauthorized" | "not_found" | "payload_too_large" | "internal_error";

// Every answer, a refusal included, is no-store: a shared cache would otherwise replay one person's
// conversation to whoever asks for the same path next.
const noStore = { "cache-control": "no-store" };

const refuse = (error: Refusal, status: number) =>
  Response.json({ error }, { status, headers: noStore });

const unauthorized = () => refuse("unauthorized", 401);
const notFound = () => refuse("not_found", 404);
const payloadTooLarge = () => refuse("payload_too_large", 413);
const internalError = () => refuse("internal_error", 500);

const conversationRoute =
  /^\/v1\/conversations\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The Worker's id for this request. The assertion does not cover it, so only a UUID reaches the log.
const requestIdOf = (request: Request): string | undefined => {
  const requestId = request.headers.get(requestIdHeader);

  return requestId !== null && uuid.test(requestId) ? requestId : undefined;
};

const sha256Hex = (bytes: ArrayBuffer) =>
  createHash("sha256").update(new Uint8Array(bytes)).digest("hex");

// A body that cannot be read in full, whether over the cap or cut off, reads as undefined.
const readBody = (request: Request): Promise<ArrayBuffer | undefined> =>
  request.arrayBuffer().catch(() => undefined);

// The body the request declares must be the body the origin reads. A declared length must equal the bytes
// read, however it is spelled. Bun gives a GET no body bytes, so a GET that declares a transfer-encoding
// would carry bytes the origin never reads, and is refused.
const bodyAsDeclared = (request: Request, bytes: ArrayBuffer): boolean => {
  const declared = request.headers.get("content-length");

  const lengthMatches =
    declared === null || (/^\d+$/.test(declared) && Number(declared) === bytes.byteLength);

  const unreadFraming = request.method === "GET" && request.headers.has("transfer-encoding");

  return lengthMatches && !unreadFraming;
};

/**
 * The assistant origin's request handler for one stage. Order: a request with no assertion header is
 * refused before its body is read; otherwise the body is read whole, its declared length must match it,
 * and the assertion is verified. Nothing else (routing, database) happens for a request that fails these. Then the session, the person's approved access and the conversation's
 * ownership are checked against the database. Responses never say why a request was refused, and a
 * failed database read answers a bare 500; its log line adds only the Worker's request id, the error's
 * class and the SQLSTATE.
 */
export const createHandler =
  (config: AssistantConfig, deps: HandlerDeps) =>
  async (request: Request): Promise<Response> => {
    const token = request.headers.get(assertionHeader);

    if (token === null) return unauthorized();

    const body = await readBody(request);

    if (body === undefined) return payloadTooLarge();

    const path = new URL(request.url).pathname;

    if (!bodyAsDeclared(request, body)) return unauthorized();

    const verified = verifyAssertion(token, {
      publicKey: config.publicKey,
      audience: config.audience,
      method: request.method,
      path,
      bodyDigest: sha256Hex(body),
      nowSeconds: deps.now().getTime() / 1000,
    });

    if (!verified.isOk) return unauthorized();

    const conversationId = request.method === "GET" ? conversationRoute.exec(path)?.[1] : undefined;

    if (conversationId === undefined) return notFound();

    const read = await readOwnedConversation(deps.db, {
      sessionId: verified.value.sid,
      conversationId,
      now: deps.now(),
    }).catch((cause: unknown) => {
      deps.log.error("conversation_read_failed", {
        requestId: requestIdOf(request),
        ...describeError(cause),
      });

      return undefined;
    });

    if (read === undefined) return internalError();

    if (read.outcome === "unauthorized") return unauthorized();

    if (read.outcome === "notFound") return notFound();

    return Response.json(read.header, { headers: noStore });
  };
