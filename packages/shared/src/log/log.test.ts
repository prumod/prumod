import { afterEach, describe, expect, it, vi } from "vitest";
import { describeError, Log } from "./log.ts";

// Typical test (design «A person's privacy»): a line says which error failed, never what it says.

afterEach(() => {
  vi.restoreAllMocks();
});

const secret = "ana@example.invalid";

function queryError() {
  const driver = Object.assign(new Error(`duplicate key (${secret})`), {
    name: "NeonDbError",
    code: "23505",
  });

  const error = new Error(`Failed query: insert\nparams: ${secret}`, { cause: driver });

  error.name = "DrizzleQueryError";

  return error;
}

describe("describeError", () => {
  it("names the classes and the SQLSTATE of a failed query, and nothing it says", () => {
    expect(describeError(queryError())).toEqual({
      errorClass: "DrizzleQueryError",
      causeClass: "NeonDbError",
      sqlState: "23505",
    });
  });

  it.each([
    ["a name that is not a class name", Object.assign(new TypeError("x"), { name: secret })],
    ["a system code of five letters", Object.assign(new TypeError("x"), { code: "EPIPE" })],
  ])("leaves out %s", (_name, error) => {
    expect(describeError(error)).toEqual({ errorClass: "TypeError" });
  });

  it("does not repeat a thrown value that is not an error", () => {
    expect(describeError(secret)).toEqual({ errorClass: "unknown" });
  });
});

describe("Log", () => {
  it("writes one JSON object with the event and the log's context", () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => {});

    new Log({ requestId: "request-1" }).error("read_failed", describeError(queryError()));

    expect(written.mock.calls).toEqual([
      [
        '{"event":"read_failed","requestId":"request-1","errorClass":"DrizzleQueryError","causeClass":"NeonDbError","sqlState":"23505"}',
      ],
    ]);
  });
});
