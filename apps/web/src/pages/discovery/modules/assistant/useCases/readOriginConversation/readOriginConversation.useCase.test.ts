import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { OriginNotConfigured } from "../../domain/exceptions/originNotConfigured.exception.js";
import { OriginUnauthorized } from "../../domain/exceptions/originUnauthorized.exception.js";
import { AssistantOriginClient } from "../../infra/outgoing/assistantOrigin/AssistantOriginClient.server.js";
import { UnconfiguredAssistantOrigin } from "../../infra/outgoing/assistantOrigin/UnconfiguredAssistantOrigin.js";
import { ReadOriginConversationUseCase } from "./readOriginConversation.useCase.js";

const context = {
  // SAFETY: the use case does not read the company; only the origin judges ownership.
  company: {} as never,
  actor: { kind: "person", userId: "u1" },
  now: new Date("2026-12-10T12:00:00Z"),
  sessionId: "a-session-id",
} as const;

const conversationId = "9f1c2c2e-3b52-4a5e-8f55-1d3b6c5d7e11";

const header = {
  id: conversationId,
  companyId: "6c0f2f0e-0c1b-4c63-9b0a-0b0b0b0b0b0b",
  createdAt: "2026-12-10T10:00:00.000Z",
  updatedAt: "2026-12-10T11:00:00.000Z",
};

// The real client, with the answer of the origin controlled.
const originAnswering = (answer: () => Response, sent: Request[] = []) =>
  new AssistantOriginClient(
    {
      hostname: "assistant-origin-testing.invalid",
      audience: "assistant-origin-testing",
      accessClientId: "id",
      accessClientSecret: "secret",
      privateKey: generateKeyPairSync("ed25519")
        .privateKey.export({ type: "pkcs8", format: "pem" })
        .toString(),
    },
    async (request) => {
      sent.push(request);

      return answer();
    },
  );

const claimsOf = (request: Request | undefined) =>
  JSON.parse(
    Buffer.from(
      (request?.headers.get("x-assistant-assertion") ?? "").split(".")[0] ?? "",
      "base64url",
    ).toString("utf8"),
  );

describe("reading a conversation through the assistant origin", () => {
  it("is refused as not configured when the stage has no origin", async () => {
    const result = await new ReadOriginConversationUseCase(
      new UnconfiguredAssistantOrigin(),
    ).execute(context, { conversationId });

    // result verification
    expect(!result.isOk && result.error).toBeInstanceOf(OriginNotConfigured);
  });

  it("asks the origin for the person's session and the conversation, and returns its header", async () => {
    const sent: Request[] = [];

    const result = await new ReadOriginConversationUseCase(
      originAnswering(() => Response.json(header), sent),
    ).execute(context, { conversationId });

    // result verification
    expect(result.isOk && result.value).toEqual(header);

    expect(claimsOf(sent[0])).toMatchObject({
      sid: "a-session-id",
      path: `/v1/conversations/${conversationId}`,
      exp: context.now.getTime() / 1000 + 60,
    });
  });

  it("passes the origin's refusal on unchanged", async () => {
    const result = await new ReadOriginConversationUseCase(
      originAnswering(() => Response.json({ error: "unauthorized" }, { status: 401 })),
    ).execute(context, { conversationId });

    // result verification
    expect(!result.isOk && result.error).toBeInstanceOf(OriginUnauthorized);
  });
});
