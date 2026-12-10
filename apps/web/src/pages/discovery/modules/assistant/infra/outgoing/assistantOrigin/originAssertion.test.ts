import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importSigningKey, sha256Hex, signAssertion } from "./originAssertion.js";

// A throwaway key made for this file. No real key is read or written anywhere.
const pair = generateKeyPairSync("ed25519");
const privateKeyPem = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();

const claims = {
  aud: "assistant-origin-testing",
  sid: "a-session-id",
  method: "GET",
  path: "/v1/conversations/9f1c2c2e-3b52-4a5e-8f55-1d3b6c5d7e11",
  bodyDigest: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  exp: 1_800_000_060,
};

describe("the origin assertion's signer", () => {
  it("signs the claims so that the origin's Ed25519 check over the body bytes accepts them", async () => {
    const key = await importSigningKey(privateKeyPem);

    const token = await signAssertion(key, claims);
    const [body, signature] = token.split(".");

    // result verification
    expect(token.split(".")).toHaveLength(2);
    expect(JSON.parse(Buffer.from(body!, "base64url").toString("utf8"))).toEqual(claims);

    expect(
      verify(
        null,
        Buffer.from(body!, "base64url"),
        pair.publicKey,
        Buffer.from(signature!, "base64url"),
      ),
    ).toBe(true);
  });

  it("writes both segments as unpadded base64url", async () => {
    const token = await signAssertion(await importSigningKey(privateKeyPem), claims);

    // result verification
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  });

  it("gives the SHA-256 of zero bytes for an empty body", async () => {
    // result verification
    expect(await sha256Hex(new Uint8Array())).toBe(claims.bodyDigest);
  });

  it.each([
    ["text that is not a PEM", "not a key"],
    ["a public key", pair.publicKey.export({ type: "spki", format: "pem" }).toString()],
    [
      "a private key that is not Ed25519",
      generateKeyPairSync("rsa", { modulusLength: 2048 })
        .privateKey.export({ type: "pkcs8", format: "pem" })
        .toString(),
    ],
  ])("refuses %s without quoting it", async (_name, pem) => {
    // result verification
    await expect(importSigningKey(pem)).rejects.toThrow(
      new Error("ASSISTANT_ORIGIN_PRIVATE_KEY must be a PKCS8 PEM Ed25519 private key."),
    );
  });
});
