import { createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as assertionVerifier from "./verifyAssertion.ts";

// Test-only key pair, generated in memory. No live key is created or stored.
const { privateKey, publicKey } = generateKeyPairSync("ed25519");

const audience = "assistant-origin-testing.prumod.eu";
const nowSeconds = Date.parse("2026-12-10T12:00:00Z") / 1000;

// Signs the payload bytes; the token is base64url(payload) + "." + base64url(signature).
const signAssertion = (payload: typeof validPayload) => {
  const body = Buffer.from(JSON.stringify(payload));
  const signature = sign(null, body, privateKey);

  return `${body.toString("base64url")}.${signature.toString("base64url")}`;
};

const validPayload = {
  aud: audience,
  sid: "session-1",
  method: "POST",
  path: "/assistant/send",
  bodyDigest: "sha256:abc",
  exp: nowSeconds + 60,
};

const expectation = {
  publicKey,
  audience,
  method: "POST",
  path: "/assistant/send",
  bodyDigest: "sha256:abc",
  nowSeconds,
};

describe("verifyAssertion", () => {
  it("accepts an assertion signed for its audience, request and unexpired time", () => {
    const token = signAssertion({
      aud: audience,
      sid: "session-1",
      method: "POST",
      path: "/assistant/send",
      bodyDigest: "sha256:abc",
      exp: nowSeconds + 60,
    });

    const result = assertionVerifier.verifyAssertion(token, {
      publicKey,
      audience,
      method: "POST",
      path: "/assistant/send",
      bodyDigest: "sha256:abc",
      nowSeconds,
    });

    expect(result.isOk).toBe(true);
  });

  it("rejects an expired assertion", () => {
    const token = signAssertion({ ...validPayload, exp: nowSeconds });

    expect(assertionVerifier.verifyAssertion(token, expectation).isOk).toBe(false);
  });

  it("rejects the wrong audience", () => {
    const token = signAssertion({ ...validPayload, aud: "assistant-origin.prumod.eu" });

    expect(assertionVerifier.verifyAssertion(token, expectation).isOk).toBe(false);
  });

  it("rejects the wrong path", () => {
    const token = signAssertion({ ...validPayload, path: "/assistant/other" });

    expect(assertionVerifier.verifyAssertion(token, expectation).isOk).toBe(false);
  });

  it("rejects the wrong method", () => {
    const token = signAssertion({ ...validPayload, method: "GET" });

    expect(assertionVerifier.verifyAssertion(token, expectation).isOk).toBe(false);
  });

  it("rejects the wrong body digest", () => {
    const token = signAssertion({ ...validPayload, bodyDigest: "sha256:def" });

    expect(assertionVerifier.verifyAssertion(token, expectation).isOk).toBe(false);
  });

  it("rejects a tampered payload that keeps the original signature", () => {
    const [, signature] = signAssertion(validPayload).split(".");
    const tamperedBody = Buffer.from(JSON.stringify({ ...validPayload, sid: "session-2" }));
    const token = `${tamperedBody.toString("base64url")}.${signature}`;

    expect(assertionVerifier.verifyAssertion(token, expectation).isOk).toBe(false);
  });

  it.each([
    ["no dot", "abcdef"],
    ["empty", ""],
    ["extra segment", "a.b.c"],
    ["bad base64url", "!!!.???"],
    ["empty signature", `${Buffer.from("{}").toString("base64url")}.`],
    ["payload that is not JSON", `${Buffer.from("nope").toString("base64url")}.AAAA`],
  ])("rejects a malformed token (%s) without throwing", (_name, token) => {
    expect(() => assertionVerifier.verifyAssertion(token, expectation)).not.toThrow();
    expect(assertionVerifier.verifyAssertion(token, expectation).isOk).toBe(false);
  });

  it("refuses an exp that JSON reads as infinite, as malformed", () => {
    // JSON.parse reads 1e309 as Infinity. The schema must refuse it, not compare the clock against it.
    const body = Buffer.from(
      `{"aud":"${audience}","sid":"session-1","method":"POST","path":"/assistant/send","bodyDigest":"sha256:abc","exp":1e309}`,
    );

    const signature = sign(null, body, privateKey);
    const token = `${body.toString("base64url")}.${signature.toString("base64url")}`;

    const result = assertionVerifier.verifyAssertion(token, expectation);

    // Reads the rejection only on the error branch, so an accepted result also fails this check.
    expect(result.isOk ? undefined : result.error).toBe("malformed");
  });

  it("rejects an assertion signed by a different key pair", () => {
    const other = generateKeyPairSync("ed25519");
    const body = Buffer.from(JSON.stringify(validPayload));
    const signature = sign(null, body, other.privateKey);
    const token = `${body.toString("base64url")}.${signature.toString("base64url")}`;

    expect(assertionVerifier.verifyAssertion(token, expectation).isOk).toBe(false);
  });

  it("accepts an assertion signed with WebCrypto Ed25519, as the Worker runtime does", async () => {
    // SAFETY: generateKey with an asymmetric algorithm such as Ed25519 resolves to a CryptoKeyPair.
    // The DOM typing also admits a single CryptoKey, which this algorithm never produces.
    const pair = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as {
      privateKey: CryptoKey;
      publicKey: CryptoKey;
    };

    const body = new TextEncoder().encode(JSON.stringify(validPayload));
    const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", pair.privateKey, body));
    const token = `${Buffer.from(body).toString("base64url")}.${Buffer.from(signature).toString("base64url")}`;

    const webCryptoPublicKey = createPublicKey({
      key: Buffer.from(await crypto.subtle.exportKey("spki", pair.publicKey)),
      format: "der",
      type: "spki",
    });

    const result = assertionVerifier.verifyAssertion(token, {
      ...expectation,
      publicKey: webCryptoPublicKey,
    });

    expect(result.isOk).toBe(true);
  });
});
