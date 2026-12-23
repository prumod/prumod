import { sha256Hex, signAssertion } from "./originAssertion.js";

/** What the Worker needs to address and authenticate to its stage's origin. */
export type OriginRequestSettings = {
  /** The stage's hostname behind the tunnel, with no scheme. */
  readonly hostname: string;
  /** What the stage's listener expects in the assertion's `aud`. */
  readonly audience: string;
  /** Cloudflare Access service token, sent on every request in front of the tunnel. */
  readonly accessClientId: string;
  readonly accessClientSecret: string;
};

export const assertionHeader = "x-assistant-assertion";

/** The Worker's request id, which the origin writes on its own log lines. The assertion does not cover it. */
export const requestIdHeader = "x-request-id";

/** How long an assertion lives. The listener refuses one at or past its expiry. */
const ASSERTION_SECONDS = 60;

/**
 * The signed GET of one conversation. A redirect is not followed: a redirect (such as the Access
 * login) must not carry the service token anywhere else.
 */
export async function conversationRequest(
  settings: OriginRequestSettings,
  key: CryptoKey,
  read: { readonly sessionId: string; readonly conversationId: string; readonly now: Date },
  requestId?: string,
): Promise<Request> {
  const path = `/v1/conversations/${read.conversationId}`;

  const assertion = await signAssertion(key, {
    aud: settings.audience,
    sid: read.sessionId,
    method: "GET",
    path,
    bodyDigest: await sha256Hex(new Uint8Array()),
    exp: read.now.getTime() / 1000 + ASSERTION_SECONDS,
  });

  const request = new Request(`https://${settings.hostname}${path}`, {
    method: "GET",
    redirect: "manual",
    headers: {
      "CF-Access-Client-Id": settings.accessClientId,
      "CF-Access-Client-Secret": settings.accessClientSecret,
      [assertionHeader]: assertion,
    },
  });

  if (requestId !== undefined) request.headers.set(requestIdHeader, requestId);

  return request;
}
