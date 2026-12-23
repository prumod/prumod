import { Log } from "@prumod/shared/log";
import { APIError } from "better-auth/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authLogging } from "./authLog.js";

// Typical test (design «A person's privacy»): what Better Auth logs reaches the log without its values.

afterEach(() => {
  vi.restoreAllMocks();
});

const token = "session-token-value";

function captured() {
  const lines: string[] = [];

  const keep = (line: string) => {
    lines.push(line);
  };

  vi.spyOn(console, "error").mockImplementation(keep);
  vi.spyOn(console, "warn").mockImplementation(keep);

  return { lines, auth: authLogging(new Log({ requestId: "request-1" })) };
}

describe("Better Auth's logging", () => {
  it.each([
    ["a refused origin", `Invalid origin: https://x.invalid/?t=${token}`, "Invalid origin"],
    ["a failed query's text", `Failed query: select\nparams: ${token}`, "Failed query"],
    ["a quoted value", `relation "${token}" does not exist`, "relation"],
    ["an e-mail at the start", `${token}@example.invalid is unknown`, undefined],
  ])("keeps only the fixed start of %s", (_name, message, reason) => {
    const { lines, auth } = captured();

    auth.logger.log("error", message);

    expect(lines).toEqual([
      JSON.stringify({ event: "auth_failed", requestId: "request-1", reason }),
    ]);
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it("reports an error by its class, whether it is the message or a detail", () => {
    const { lines, auth } = captured();
    const error = new TypeError(token);

    auth.logger.log("error", "Failed to create verification", error);
    // SAFETY: Better Auth passes an error as the message in some places, against its own type.
    auth.logger.log("error", error as never);

    expect(lines.map((line) => JSON.parse(line))).toEqual([
      {
        event: "auth_failed",
        requestId: "request-1",
        reason: "Failed to create verification",
        errorClass: "TypeError",
      },
      {
        event: "auth_failed",
        requestId: "request-1",
        reason: "TypeError",
        errorClass: "TypeError",
      },
    ]);
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  it("does not log an APIError again, and logs any other error that escapes an endpoint", () => {
    const { lines, auth } = captured();

    auth.onError(new APIError("INTERNAL_SERVER_ERROR", { message: token }));
    auth.onError(new RangeError(token));

    expect(lines.map((line) => JSON.parse(line))).toEqual([
      {
        event: "auth_failed",
        requestId: "request-1",
        reason: "Unhandled",
        errorClass: "RangeError",
      },
    ]);
  });
});
