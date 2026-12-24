import { afterEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { createWorkersAI } from "workers-ai-provider";
import { z } from "zod";
import { Log } from "@prumod/shared/log";
import { AiSdkAssistantRuntime } from "./AiSdkAssistantRuntime.server.js";

const request = {
  instructions: "",
  messages: [{ role: "user" as const, content: "Olá" }],
  tools: {
    definitions: () => [],
    hasPendingConfirmation: () => false,
    call: async () => Promise.reject(new Error("no tools")),
    reject: () => {
      throw new Error("no tools");
    },
    limitRefused: () => false,
  },
  maxSteps: 1,
};

function failingBinding(message: string) {
  const calls = { count: 0 };

  const binding = {
    run: async () => {
      calls.count += 1;

      throw new Error(message);
    },
  };

  return { binding, calls };
}

const LoggedFailure = z.object({ event: z.string(), statusCode: z.number().optional() });

function loggedStatusCodes(spy: MockInstance<typeof console.error>) {
  return spy.mock.calls
    .map(([line]) => LoggedFailure.parse(JSON.parse(String(line))))
    .filter((entry) => entry.event === "assistant_provider_failed")
    .map((entry) => entry.statusCode);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a Workers AI failure through the real provider", () => {
  it("stops waiting for an unresponsive provider after one call", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const binding = { run: vi.fn(() => new Promise<never>(() => {})) };

    // SAFETY: the provider calls only `run` on the binding.
    const runtime = new AiSdkAssistantRuntime(
      createWorkersAI({ binding: binding as never })("model"),
      {},
      undefined,
      new Log(),
      { callMs: 100, runMs: 5000, summarizeMs: 5000 },
    );

    const start = performance.now();

    await expect(runtime.run(request)).resolves.toMatchObject({
      outcome: "unavailable",
      unavailableReason: "error",
    });
    expect(performance.now() - start).toBeLessThan(2000);
    expect(binding.run).toHaveBeenCalledTimes(1);
    expect(loggedStatusCodes(errors)).toHaveLength(1);
  });

  it("includes the wait before a retry in the run deadline", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const { binding, calls } = failingBinding(
      "InferenceUpstreamError: 3040: Capacity temporarily exceeded, please try again.",
    );

    // SAFETY: the provider calls only `run` on the binding.
    const runtime = new AiSdkAssistantRuntime(
      createWorkersAI({ binding: binding as never })("model"),
      {},
      undefined,
      new Log(),
      { callMs: 5000, runMs: 100, summarizeMs: 5000 },
    );

    const start = performance.now();

    await expect(runtime.run(request)).resolves.toMatchObject({ outcome: "unavailable" });
    expect(calls.count).toBe(1);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("reaches the runtime as HTTP 429 for capacity (3040), which gets one retry", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    const { binding, calls } = failingBinding(
      "InferenceUpstreamError: 3040: Capacity temporarily exceeded, please try again.",
    );

    // SAFETY: the provider calls only `run` on the binding.
    const runtime = new AiSdkAssistantRuntime(
      createWorkersAI({ binding: binding as never })("model"),
    );

    await expect(runtime.run(request)).resolves.toMatchObject({
      outcome: "unavailable",
      unavailableReason: "error",
    });
    expect(calls.count).toBe(2);
    expect(loggedStatusCodes(errors)).toEqual([429]);
  });

  it("reaches the runtime as HTTP 429 for the daily limit (3036), which is not retried", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    const { binding, calls } = failingBinding(
      "InferenceUpstreamError: 3036: You have used up your daily free allocation of 10,000 neurons.",
    );

    // SAFETY: the provider calls only `run` on the binding.
    const runtime = new AiSdkAssistantRuntime(
      createWorkersAI({ binding: binding as never })("model"),
    );

    await expect(runtime.run(request)).resolves.toMatchObject({
      outcome: "unavailable",
      unavailableReason: "dailyLimit",
    });
    expect(calls.count).toBe(1);
    expect(loggedStatusCodes(errors)).toEqual([429]);
  });
});

describe("a tool that throws", () => {
  it("logs the tool's failure once, with the request id and without the error's text", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    vi.spyOn(console, "log").mockImplementation(() => {});

    const binding = {
      run: async () => ({
        response: "",
        tool_calls: [{ id: "call-1", name: "listLotes", arguments: "{}" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    };

    // SAFETY: the provider calls only `run` on the binding.
    const runtime = new AiSdkAssistantRuntime(
      createWorkersAI({ binding: binding as never })("model"),
      {},
      undefined,
      new Log({ requestId: "request-1" }),
    );

    const failing = {
      ...request.tools,
      definitions: () => [
        { name: "listLotes", description: "", inputSchema: z.object({}), kind: "read" as const },
      ],
      call: async () =>
        Promise.reject(
          new Error("Failed query: select\nparams: Rua do Segredo", { cause: new TypeError("x") }),
        ),
    };

    await expect(runtime.run({ ...request, tools: failing, maxSteps: 3 })).resolves.toMatchObject({
      outcome: "unavailable",
      unavailableReason: "error",
    });
    expect(errors.mock.calls).toEqual([
      [
        JSON.stringify({
          event: "assistant_tool_failed",
          requestId: "request-1",
          toolName: "listLotes",
          errorClass: "Error",
          causeClass: "TypeError",
        }),
      ],
    ]);
  });
});
