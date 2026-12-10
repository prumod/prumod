// The Ed25519 assertion that the assistant origin's listener verifies (apps/assistant,
// `verifyAssertion`): `base64url(claims JSON).base64url(signature over those bytes)`. It uses only
// Web Crypto, which the Worker has.

/** The claims the listener checks, exactly these six. */
export type OriginAssertionClaims = {
  readonly aud: string;
  readonly sid: string;
  readonly method: string;
  readonly path: string;
  /** SHA-256, hex, of the request body; of zero bytes for a GET. */
  readonly bodyDigest: string;
  /** UNIX seconds. */
  readonly exp: number;
};

const invalidKey = "ASSISTANT_ORIGIN_PRIVATE_KEY must be a PKCS8 PEM Ed25519 private key.";

const pkcs8Pem = /^\s*-{5}BEGIN PRIVATE KEY-{5}([A-Za-z0-9+/=\s]+)-{5}END PRIVATE KEY-{5}\s*$/;

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll(/\s/g, "")), (character) => character.charCodeAt(0));

/**
 * The signing key of a PKCS8 PEM Ed25519 private key. Throws, without quoting the text, when it is
 * anything else: a wrong key is a configuration error and must stop the request, not be returned.
 */
export async function importSigningKey(pem: string): Promise<CryptoKey> {
  const body = pkcs8Pem.exec(pem)?.[1];

  if (body === undefined) throw new Error(invalidKey);

  try {
    return await crypto.subtle.importKey("pkcs8", fromBase64(body), { name: "Ed25519" }, false, [
      "sign",
    ]);
  } catch {
    throw new Error(invalidKey);
  }
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The header value for these claims: the claims' bytes and the signature over those same bytes. */
export async function signAssertion(
  key: CryptoKey,
  claims: OriginAssertionClaims,
): Promise<string> {
  const body = new TextEncoder().encode(JSON.stringify(claims));
  const signature = await crypto.subtle.sign({ name: "Ed25519" }, key, body);

  return `${toBase64Url(body)}.${toBase64Url(new Uint8Array(signature))}`;
}
