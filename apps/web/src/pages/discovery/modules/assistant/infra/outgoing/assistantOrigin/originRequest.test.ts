import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importSigningKey } from "./originAssertion.js";
import { conversationRequest } from "./originRequest.js";

const pair = generateKeyPairSync("ed25519");

const settings = {
  hostname: "assistant-origin-testing.invalid",
  audience: "assistant-origin-testing",
  accessClientId: "access-client-id.test",
  accessClientSecret: "access-client-secret-test",
};

const now = new Date("2026-12-10T12:00:00Z");
const conversationId = "9f1c2c2e-3b52-4a5e-8f55-1d3b6c5d7e11";

const build = async () =>
  conversationRequest(
    settings,
    await importSigningKey(pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString()),
    { sessionId: "a-session-id", conversationId, now },
  );

describe("the request to the assistant origin", () => {
  it("is a GET of the conversation on the stage's hostname", async () => {
    const request = await build();

    // result verification
    expect(request.method).toBe("GET");
    expect(request.url).toBe(`https://${settings.hostname}/v1/conversations/${conversationId}`);
  });

  it("carries the Access service token on its two headers", async () => {
    const request = await build();

    // result verification
    expect(request.headers.get("CF-Access-Client-Id")).toBe(settings.accessClientId);
    expect(request.headers.get("CF-Access-Client-Secret")).toBe(settings.accessClientSecret);
  });

  it("carries an assertion for this audience, session, method, path and empty body, valid for one minute", async () => {
    const request = await build();
    const [body, signature] = request.headers.get("x-assistant-assertion")!.split(".");

    // result verification
    expect(
      verify(
        null,
        Buffer.from(body!, "base64url"),
        pair.publicKey,
        Buffer.from(signature!, "base64url"),
      ),
    ).toBe(true);

    expect(JSON.parse(Buffer.from(body!, "base64url").toString("utf8"))).toEqual({
      aud: settings.audience,
      sid: "a-session-id",
      method: "GET",
      path: `/v1/conversations/${conversationId}`,
      bodyDigest: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      exp: now.getTime() / 1000 + 60,
    });
  });

  it("does not follow a redirect, so the Access credentials never leave the hostname", async () => {
    // result verification
    expect((await build()).redirect).toBe("manual");
  });
});
