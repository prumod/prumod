import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  getServerFunction,
  postServerFunction,
  serverFunctionId,
  signInAsGuest,
} from "../../support/serverFunctions.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

// What src/start.ts adds to every server function, seen over HTTP on the compiled Worker: an
// unexpected error is a 500 that the log names, a refusal passes unchanged, and a request from
// another site is refused (#502). Run `bun run build` first.

let application: TestApplication;
let cookie: string;

beforeAll(async () => {
  application = await createTestApplication(0, undefined, "development");
  ({ cookie } = await signInAsGuest(application, "administrator"));
}, 240_000);

afterAll(() => application?.close(), 60_000);

describe("a server function's failures, over HTTP", () => {
  it("answers 500 without the error's text and logs request_failed under the same id", async () => {
    await application.db.execute(sql`ALTER TABLE context_item RENAME TO context_item_away`);

    try {
      const response = await getServerFunction(application, "getContext", { cookie });
      const requestId = response.headers.get("x-request-id");

      // result verification
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ status: "failed" });
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/);

      // communication verification: the Worker's output arrives after its answer
      await vi.waitFor(() => expect(application.output()).toContain(requestId), 5_000);
      expect(application.output()).toContain("request_failed");
      expect(application.output()).toContain("getContext");
    } finally {
      await application.db.execute(sql`ALTER TABLE context_item_away RENAME TO context_item`);
    }
  });

  it.each([
    ["an unknown function", "0".repeat(64), "{}"],
    ["input that is not JSON", serverFunctionId("changeAccess"), "{ not json"],
  ])("answers 500 without the error's text to %s", async (_name, id, body) => {
    const response = await fetch(`${application.origin}/_serverFn/${id}`, {
      method: "POST",
      headers: {
        cookie,
        origin: application.origin,
        "x-tsr-serverFn": "true",
        "content-type": "application/json",
      },
      body,
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ status: "failed" });
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("answers a person without a session with the application's own 401", async () => {
    const response = await getServerFunction(application, "getContext");

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sem sessão iniciada." });
  });

  it("answers 400 to input the function's schema refuses", async () => {
    const response = await postServerFunction(application, "changeAccess", {
      cookie,
      data: { userId: "someone", action: "promote" },
    });

    expect(response.status).toBe(400);
    expect(response.headers.get("x-request-id")).toBeNull();
  });

  it.each([
    ["Sec-Fetch-Site", { "sec-fetch-site": "cross-site" }],
    ["a foreign Origin", { origin: "https://other.example" }],
  ])("refuses a call that another site sends with the session (%s)", async (_name, from) => {
    const response = await fetch(
      `${application.origin}/_serverFn/${serverFunctionId("getContext")}`,
      { headers: { cookie, "x-tsr-serverFn": "true", ...from } },
    );

    expect(response.status).toBe(403);
    // Start's own refusal, before the application runs.
    expect(await response.text()).toBe("Forbidden");
  });
});
