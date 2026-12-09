import { APICallError } from "ai";
import { describe, expect, it } from "vitest";
import { classifyProviderError } from "./providerUnavailability.js";

/** An Anthropic Messages API refusal, as `@ai-sdk/anthropic` raises it. */
function anthropicError(statusCode: number, type: string, message: string) {
  return new APICallError({
    message,
    url: "https://api.anthropic.com/v1/messages",
    requestBodyValues: {},
    statusCode,
    responseBody: JSON.stringify({
      type: "error",
      error: { type, message },
      request_id: "req_01J3036ABCDEF",
    }),
    data: { type: "error", error: { type, message } },
  });
}

describe("a provider error", () => {
  it("whose text holds the digits 3036 is not the daily limit", () => {
    const error = anthropicError(
      400,
      "invalid_request_error",
      "prompt is too long: 203036 tokens > 200000 maximum",
    );

    // result verification
    expect(classifyProviderError(error)).toEqual({ retryable: false, reason: "error" });
  });

  it("whose text speaks of a daily neuron allocation is not the daily limit", () => {
    const error = anthropicError(
      400,
      "invalid_request_error",
      "daily report: neuron count exceeded in the prompt",
    );

    // result verification
    expect(classifyProviderError(error)).toEqual({ retryable: false, reason: "error" });
  });

  it("whose text holds the digits 3040 or a timeout is not retried", () => {
    const error = anthropicError(
      400,
      "invalid_request_error",
      "prompt is too long: 203040 tokens; request timeout overloaded",
    );

    // result verification
    expect(classifyProviderError(error)).toEqual({ retryable: false, reason: "error" });
  });

  it("that is not a provider response is not retried, whatever its text", () => {
    // result verification
    expect(classifyProviderError(new Error("fetch failed: 3040 timeout"))).toEqual({
      retryable: false,
      reason: "error",
    });
  });

  it.each([429, 500, 529])("with HTTP %i gets one retry", (statusCode) => {
    // result verification
    expect(classifyProviderError(anthropicError(statusCode, "api_error", "x"))).toEqual({
      retryable: true,
      reason: "error",
    });
  });

  it("that the AI SDK marks retryable without a status, such as a lost connection, gets one retry", () => {
    const error = new APICallError({
      message: "Cannot connect to API: fetch failed",
      url: "https://api.anthropic.com/v1/messages",
      requestBodyValues: {},
      isRetryable: true,
    });

    // result verification
    expect(classifyProviderError(error)).toEqual({ retryable: true, reason: "error" });
  });
});
