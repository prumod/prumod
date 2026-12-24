import { afterEach, describe, expect, it, vi } from "vitest";
import { handleRequest } from "./observability.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("server request observability", () => {
  it("returns a safe error, logs sanitized failure metadata, and alerts", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => {});
    const alert = vi.fn();

    const response = await handleRequest(
      "saveConversation",
      "abc123",
      async () => {
        throw new Error("database password must never leave the process");
      },
      { onFailure: alert },
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Request failed. Try again." });
    expect(response.headers.get("X-Request-ID")).toMatch(/^[0-9a-f-]{36}$/);
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "request_failed",
        operation: "saveConversation",
        revision: "abc123",
        errorType: "Error",
      }),
    );
    expect(JSON.stringify(failed.mock.calls)).not.toContain("database password");
    expect(alert).toHaveBeenCalledOnce();
  });

  it("does not alert a malformed request", async () => {
    const alert = vi.fn();

    const response = await handleRequest(
      "saveConversation",
      "abc123",
      async () => {
        throw new SyntaxError("invalid payload");
      },
      { onFailure: alert },
    );

    expect(response.status).toBe(400);
    expect(alert).not.toHaveBeenCalled();
  });
});
