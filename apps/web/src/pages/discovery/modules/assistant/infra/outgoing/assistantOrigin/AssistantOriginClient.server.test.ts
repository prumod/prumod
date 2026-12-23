import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OriginConversationNotFound } from "../../../domain/exceptions/originConversationNotFound.exception.js";
import { OriginUnauthorized } from "../../../domain/exceptions/originUnauthorized.exception.js";
import { OriginUnavailable } from "../../../domain/exceptions/originUnavailable.exception.js";
import { AssistantOriginClient } from "./AssistantOriginClient.server.js";

const privateKeyPem = generateKeyPairSync("ed25519")
  .privateKey.export({ type: "pkcs8", format: "pem" })
  .toString();

const settings = {
  hostname: "assistant-origin-testing.invalid",
  audience: "assistant-origin-testing",
  accessClientId: "access-client-id.test",
  accessClientSecret: "access-client-secret-test",
  privateKey: privateKeyPem,
};

const call = {
  sessionId: "a-session-id",
  conversationId: "9f1c2c2e-3b52-4a5e-8f55-1d3b6c5d7e11",
  now: new Date("2026-12-10T12:00:00Z"),
};

const header = {
  id: call.conversationId,
  companyId: "6c0f2f0e-0c1b-4c63-9b0a-0b0b0b0b0b0b",
  createdAt: "2026-12-10T10:00:00.000Z",
  updatedAt: "2026-12-10T11:00:00.000Z",
};

const answering = (response: () => Response | Promise<Response>) => {
  const received: Request[] = [];

  const send = async (request: Request) => {
    received.push(request);

    return response();
  };

  return { received, client: new AssistantOriginClient(settings, send) };
};

const refusal = (error: string, status: number) => Response.json({ error }, { status });

// What an operator may read must never carry a secret, however the transport fails.
const secrets = [
  privateKeyPem,
  settings.accessClientSecret,
  settings.accessClientId,
  "x-assistant-assertion",
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the client of the assistant origin", () => {
  it("returns the conversation header that the origin answers with", async () => {
    const { client, received } = answering(() => Response.json(header));

    const result = await client.readConversationHeader(call);

    // result verification
    expect(result.isOk && result.value).toEqual(header);
    expect(received).toHaveLength(1);
    expect(received[0]?.url).toBe(
      `https://${settings.hostname}/v1/conversations/${call.conversationId}`,
    );
  });

  it("sends the Access service token and the signed assertion with the request", async () => {
    const { client, received } = answering(() => Response.json(header));

    await client.readConversationHeader(call);

    // communication verification
    expect(received[0]?.headers.get("CF-Access-Client-Id")).toBe(settings.accessClientId);
    expect(received[0]?.headers.get("CF-Access-Client-Secret")).toBe(settings.accessClientSecret);
    expect(received[0]?.headers.get("x-assistant-assertion")).toMatch(/^[\w-]+\.[\w-]+$/);
  });

  it("sends the request's id, which the origin's log lines carry", async () => {
    const received: Request[] = [];

    const send = async (request: Request) => {
      received.push(request);

      return Response.json(header);
    };

    await new AssistantOriginClient(
      settings,
      send,
      undefined,
      "2b0c6f0e-0c1b-4c63-9b0a-0b0b0b0b0b0b",
    ).readConversationHeader(call);
    await new AssistantOriginClient(settings, send).readConversationHeader(call);

    // communication verification
    expect(received.map((request) => request.headers.get("x-request-id"))).toEqual([
      "2b0c6f0e-0c1b-4c63-9b0a-0b0b0b0b0b0b",
      null,
    ]);
  });

  it("maps a 401 to OriginUnauthorized", async () => {
    const result = await answering(() =>
      refusal("unauthorized", 401),
    ).client.readConversationHeader(call);

    // result verification
    expect(!result.isOk && result.error).toBeInstanceOf(OriginUnauthorized);
  });

  it("maps a 404 to OriginConversationNotFound", async () => {
    const result = await answering(() => refusal("not_found", 404)).client.readConversationHeader(
      call,
    );

    // result verification
    expect(!result.isOk && result.error).toBeInstanceOf(OriginConversationNotFound);
  });

  it.each([
    ["a 500", () => refusal("internal_error", 500)],
    ["a 413", () => refusal("payload_too_large", 413)],
    ["a 403 from Access in front of the tunnel", () => new Response("denied", { status: 403 })],
    [
      "a redirect to the Access login",
      () => new Response(null, { status: 302, headers: { location: "https://x.invalid/login" } }),
    ],
    ["a 200 that is not JSON", () => new Response("<html></html>", { status: 200 })],
    ["a 200 that is not a conversation header", () => Response.json({ id: 1 })],
  ])("maps %s to OriginUnavailable", async (_name, response) => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await answering(response).client.readConversationHeader(call);

    // result verification
    expect(!result.isOk && result.error).toBeInstanceOf(OriginUnavailable);
  });

  it("maps a network failure to OriginUnavailable and logs one line that names no secret", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    // A transport error can quote the request it failed on, headers included.
    const leaky = answering(() => {
      throw new TypeError(`fetch failed for ${secrets.join(" ")}`);
    });

    const result = await leaky.client.readConversationHeader(call);

    // result verification
    expect(!result.isOk && result.error).toBeInstanceOf(OriginUnavailable);
    expect(logged.mock.calls).toEqual([
      [
        JSON.stringify({
          event: "assistant_origin_unavailable",
          reason: "network",
          errorClass: "TypeError",
        }),
      ],
    ]);

    const text = JSON.stringify([result, logged.mock.calls, !result.isOk && result.error.message]);

    expect(secrets.filter((secret) => text.includes(secret))).toEqual([]);
  });

  it("logs the status of an unexpected answer, and nothing the answer says", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await answering(
      () => new Response(secrets.join(" "), { status: 502 }),
    ).client.readConversationHeader(call);

    // result verification
    expect(logged.mock.calls).toEqual([
      [JSON.stringify({ event: "assistant_origin_unavailable", reason: "status", status: 502 })],
    ]);
  });

  it("fails loudly, without the key, when the configured private key cannot sign", async () => {
    const client = new AssistantOriginClient({ ...settings, privateKey: "not a key" }, async () =>
      Response.json(header),
    );

    // result verification
    await expect(client.readConversationHeader(call)).rejects.toThrow(
      "ASSISTANT_ORIGIN_PRIVATE_KEY must be a PKCS8 PEM Ed25519 private key.",
    );
  });
});
