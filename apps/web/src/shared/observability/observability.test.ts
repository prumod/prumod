import { afterEach, describe, expect, it, vi } from "vitest";
import { handleRequest } from "./observability.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("server request observability", () => {
  it("returns a safe error, and logs sanitized failure metadata", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handleRequest(
      "saveConversation",
      "abc123",
      new Request("https://prumod.invalid"),
      async () => {
        throw new Error("database password must never leave the process");
      },
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Request failed. Try again." });
    expect(response.headers.get("X-Request-ID")).toMatch(/^[0-9a-f-]{36}$/);
    expect(failed).toHaveBeenCalledOnce();
    expect(JSON.parse(String(failed.mock.calls[0]?.[0]))).toMatchObject({
      event: "request_failed",
      operation: "saveConversation",
      requestId: response.headers.get("X-Request-ID"),
      revision: "abc123",
      errorClass: "Error",
    });
    expect(JSON.stringify(failed.mock.calls)).not.toContain("database password");
  });

  it("does not log a malformed request", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await handleRequest(
      "saveConversation",
      "abc123",
      new Request("https://prumod.invalid"),
      async () => {
        throw new SyntaxError("invalid payload");
      },
    );

    expect(response.status).toBe(400);
    expect(failed).not.toHaveBeenCalled();
  });
});
