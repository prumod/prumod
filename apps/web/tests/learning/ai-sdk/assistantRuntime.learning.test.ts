// Learning tests for ticket #268 (assistant runtime on the AI SDK), moved from the spike for issue #337.
// The AI SDK and @ai-sdk/anthropic are the versions apps/web pins (ai 7.0.188, @ai-sdk/anthropic 4.0.113).
// Each case runs against two servers: the scripted stand-in, and the repo's controlled Anthropic server
// (apps/web/tests/support/assistantWorld.ts). A difference between them is drift in the fake.
// No paid call: the API key is a placeholder, and the servers run on 127.0.0.1.
import { createAnthropic } from "@ai-sdk/anthropic";
import { APICallError, generateText, stepCountIs, tool } from "ai";
import { afterEach, describe, expect, test } from "vitest";
import { z } from "zod";
import { startControlledAnthropicServer } from "../../support/assistantWorld";
import { startAnthropicStandIn } from "./anthropicStandIn";
import {
  anthropicMessage,
  anthropicToolUses,
  type WireResponder,
  type WireServer,
} from "./anthropicWire";

const PLACEHOLDER_KEY = "learning-placeholder-key";

async function startRepoControlledServer(respond: WireResponder): Promise<WireServer> {
  const controlled = await startControlledAnthropicServer(undefined, respond);

  return { baseURL: controlled.baseURL, requests: controlled.requests, stop: controlled.close };
}

const targets = [
  { name: "scripted stand-in", start: startAnthropicStandIn },
  { name: "repo controlled server", start: startRepoControlledServer },
];

describe.each(targets)("$name", (target) => {
  const servers: WireServer[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.stop()));
  });

  async function serve(respond: WireResponder): Promise<WireServer> {
    const server = await target.start(respond);
    servers.push(server);

    return server;
  }

  describe("#268 retries: the design says one retry", () => {
    test("default maxRetries makes 3 attempts on a 529; maxRetries: 1 makes 2", async () => {
      const overloaded = () =>
        new Response(
          JSON.stringify({
            type: "error",
            error: { type: "overloaded_error", message: "Overloaded" },
          }),
          { status: 529, headers: { "content-type": "application/json", "retry-after-ms": "0" } },
        );

      const defaultServer = await serve(overloaded);

      const anthropicDefault = createAnthropic({
        baseURL: defaultServer.baseURL,
        apiKey: PLACEHOLDER_KEY,
      });

      await expect(
        generateText({ model: anthropicDefault("claude-haiku-5-5"), prompt: "ping" }),
      ).rejects.toThrow();
      expect(defaultServer.requests.length).toBe(3);

      const oneRetryServer = await serve(overloaded);

      const anthropicOne = createAnthropic({
        baseURL: oneRetryServer.baseURL,
        apiKey: PLACEHOLDER_KEY,
      });

      await expect(
        generateText({ model: anthropicOne("claude-haiku-5-5"), prompt: "ping", maxRetries: 1 }),
      ).rejects.toThrow();
      expect(oneRetryServer.requests.length).toBe(2);
    }, 30_000);
  });

  describe("#268 prompt caching, effort and usage on the wire", () => {
    test("cacheControl on the prefix reaches the request; cache-read tokens come back in usage", async () => {
      const server = await serve(() =>
        anthropicMessage({
          usage: {
            input_tokens: 12,
            output_tokens: 3,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 1500,
          },
        }),
      );

      const anthropic = createAnthropic({ baseURL: server.baseURL, apiKey: PLACEHOLDER_KEY });
      const cache = { anthropic: { cacheControl: { type: "ephemeral" } } };

      // AI SDK 7 rejects system messages in `messages`; instructions go in `instructions`.
      const result = await generateText({
        model: anthropic("claude-haiku-5-5"),
        instructions: { role: "system", content: "fixed instructions", providerOptions: cache },
        messages: [
          { role: "user", content: "history turn", providerOptions: cache },
          { role: "user", content: "current turn" },
        ],
        providerOptions: { anthropic: { effort: "low" } },
      });

      const sent = server.requests[0];
      expect(sent.path).toBe("/v1/messages");
      expect(sent.body.model).toBe("claude-haiku-5-5");
      expect(JSON.stringify(sent.body)).toContain('"cache_control"');
      expect(sent.body.output_config).toEqual({ effort: "low" });

      // Field names checked against the pinned provider; adjust only if this fails.
      expect(result.usage.inputTokenDetails.cacheReadTokens).toBe(1500);
      expect(result.usage.inputTokens).toBeGreaterThan(0);
      expect(result.usage.outputTokens).toBe(3);
    });
  });

  describe("#268 error classification input", () => {
    test("a 4xx from the provider throws APICallError with statusCode and responseBody", async () => {
      // SYNTHETIC body: it proves the mechanism only. The spend-limit text must come from a real recorded response.
      const server = await serve(
        () =>
          new Response(
            JSON.stringify({
              type: "error",
              error: { type: "invalid_request_error", message: "SYNTHETIC spend-limit fixture" },
            }),
            { status: 400, headers: { "content-type": "application/json" } },
          ),
      );

      const anthropic = createAnthropic({ baseURL: server.baseURL, apiKey: PLACEHOLDER_KEY });

      const failed = generateText({ model: anthropic("claude-haiku-5-5"), prompt: "ping" });

      await expect(failed).rejects.toBeInstanceOf(APICallError);
      await expect(failed).rejects.toMatchObject({
        statusCode: 400,
        isRetryable: false,
        responseBody: expect.stringContaining("SYNTHETIC spend-limit fixture"),
      });
      expect(server.requests.length).toBe(1);
    });
  });

  describe("#268 the guard, not the framework, must cap tool calls", () => {
    test("stepCountIs(10) counts model steps, so 12 tool calls in one step all run", async () => {
      let executed = 0;

      const server = await serve((_request, count) =>
        count === 1
          ? anthropicToolUses(
              Array.from({ length: 12 }, (_, index) => ({
                id: `toolu_${index}`,
                name: "searchLotes",
                input: { distanceKm: 50 },
              })),
            )
          : anthropicMessage({ content: [{ type: "text", text: "done" }] }),
      );

      const anthropic = createAnthropic({ baseURL: server.baseURL, apiKey: PLACEHOLDER_KEY });

      const result = await generateText({
        model: anthropic("claude-haiku-5-5"),
        prompt: "search",
        tools: {
          searchLotes: tool({
            description: "search",
            inputSchema: z.object({ distanceKm: z.number() }),
            execute: async () => {
              executed += 1;

              return { count: 0 };
            },
          }),
        },
        stopWhen: stepCountIs(10),
      });

      expect(executed).toBe(12);
      expect(result.steps.length).toBe(2);
    });

    test("stepCountIs(10) stops after 10 model calls when each step makes one call", async () => {
      const server = await serve((_request, count) =>
        anthropicToolUses([
          { id: `toolu_${count}`, name: "searchLotes", input: { distanceKm: 50 } },
        ]),
      );

      const anthropic = createAnthropic({ baseURL: server.baseURL, apiKey: PLACEHOLDER_KEY });

      await generateText({
        model: anthropic("claude-haiku-5-5"),
        prompt: "search",
        tools: {
          searchLotes: tool({
            description: "search",
            inputSchema: z.object({ distanceKm: z.number() }),
            execute: async () => ({ count: 0 }),
          }),
        },
        stopWhen: stepCountIs(10),
      });

      expect(server.requests.length).toBe(10);
    });
  });

  describe("#268 tool approval (design: needsApproval)", () => {
    test("a tool with needsApproval is not executed and the run reports an approval request", async () => {
      let executed = 0;

      const server = await serve(() =>
        anthropicToolUses([
          { id: "toolu_apply", name: "setLoteCategoria", input: { loteId: "x" } },
        ]),
      );

      const anthropic = createAnthropic({ baseURL: server.baseURL, apiKey: PLACEHOLDER_KEY });

      const result = await generateText({
        model: anthropic("claude-haiku-5-5"),
        prompt: "change the categoria",
        tools: {
          setLoteCategoria: tool({
            description: "set categoria",
            inputSchema: z.object({ loteId: z.string() }),
            needsApproval: true,
            execute: async () => {
              executed += 1;

              return { ok: true };
            },
          }),
        },
        stopWhen: stepCountIs(10),
      });

      expect(executed).toBe(0);
      const approvals = result.content.filter((part) => part.type === "tool-approval-request");
      expect(approvals.length).toBe(1);
    });
  });
});
