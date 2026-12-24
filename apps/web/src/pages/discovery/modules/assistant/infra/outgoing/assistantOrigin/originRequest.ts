import { sha256Hex, signAssertion } from "./originAssertion.js";

export type OriginRequestSettings = {
  readonly hostname: string;
  readonly audience: string;
  readonly accessClientId: string;
  readonly accessClientSecret: string;
};

export const assertionHeader = "x-assistant-assertion";

export const requestIdHeader = "x-request-id";

const ASSERTION_SECONDS = 60;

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
