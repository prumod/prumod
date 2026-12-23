import { request as playwrightRequest, type APIRequestContext } from "@playwright/test";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getServerFunction, serverFunctionId } from "../../support/serverFunctions.js";
import { signInWithFakeGoogle } from "../../support/testAuth.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

// Typical test (design «A person's privacy»): when the database fails, the compiled Worker logs which
// request failed and why, and neither its log nor its answer holds the failed query's SQL or
// parameters. By default TanStack Start logs nothing and sends the raw error to the browser, and Better
// Auth prints it, so only the real Worker shows that src/start.ts and the auth logger replace that. The missing tables stay missing: each
// test breaks its own.
//
// Run `bun run build` first: the test Worker serves apps/web/dist.

const ana = { sub: "google-ana", email: "ana@exemplo.test", emailVerified: true, name: "Ana" };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

let application: TestApplication;
let api: APIRequestContext;
let cookie: string;

beforeAll(async () => {
  application = await createTestApplication();

  await application.db.execute(sql`
    INSERT INTO "user" (id, name, email, "emailVerified")
    VALUES ('user-ana', ${ana.name}, ${ana.email}, true)`);
  await application.db.execute(sql`
    INSERT INTO account (id, "accountId", "providerId", "userId")
    VALUES ('account-ana', ${ana.sub}, 'google', 'user-ana')`);
  await application.db.execute(sql`
    INSERT INTO user_access (user_id, administrator, approved, status, company_id)
    VALUES ('user-ana', false, true, 'approved', (SELECT id FROM company LIMIT 1))`);

  api = await playwrightRequest.newContext();

  const cookies = await signInWithFakeGoogle(api, application.origin, ana);

  cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
}, 240_000);

afterAll(async () => {
  await api?.dispose();
  await application?.close();
}, 60_000);

/** The Worker's log lines that carry the request's id, once there is one. */
async function linesOf(requestId: string) {
  return vi.waitFor(
    () => {
      const lines = application
        .output()
        .split("\n")
        .filter((line) => line.includes(requestId));

      expect(lines).not.toEqual([]);

      return lines;
    },
    { timeout: 5_000 },
  );
}

/** What a failed query's error says: its SQL, the person's id and the session's token. */
function expectNoQuery(text: string) {
  expect(text).not.toMatch(/Failed query|params:|user-ana/);

  const token = decodeURIComponent(cookie.split("=")[1] ?? "").split(".")[0] ?? "";

  expect(token).not.toBe("");
  expect(text).not.toContain(token);
}

describe("a failed database query", () => {
  it("in a server function is one request_failed line under the answer's X-Request-ID", async () => {
    // Input the validator refuses is the caller's mistake: it gets an id and leaves no line.
    const refused = await getServerFunction(application, "getConcurso", { cookie });
    const refusedId = refused.headers.get("x-request-id") ?? "";

    expect(refusedId).toMatch(uuid);

    await application.db.execute(sql`ALTER TABLE conversation RENAME TO conversation_away`);

    const response = await getServerFunction(application, "getConversation", { cookie });
    const requestId = response.headers.get("x-request-id") ?? "";

    // Start answers a thrown error as a serialized reply, which the browser's client rethrows.
    const body = await response.text();

    expect(body).toContain("Request failed. Try again.");
    expect(requestId).toMatch(uuid);
    expectNoQuery(body);

    const lines = await linesOf(requestId);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"event":"request_failed"');
    expect(lines[0]).toContain('"operation":"getConversation"');
    expect(application.output()).not.toContain(refusedId);
    expect(lines[0]).toContain('"sqlState":"42P01"');
    expectNoQuery(application.output());
  });

  it("in Better Auth is an auth_failed line under the answer's X-Request-ID", async () => {
    await application.db.execute(sql`ALTER TABLE session RENAME TO session_away`);

    const response = await application.request("/api/auth/get-session", cookie);
    const requestId = response.headers.get("x-request-id") ?? "";

    expect(response.status).toBe(500);
    expect(requestId).toMatch(uuid);

    const lines = await linesOf(requestId);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"event":"auth_failed"');
    expect(lines[0]).toContain('"sqlState":"42P01"');
    expectNoQuery(application.output());
  });
});

describe("a server function called from another site", () => {
  it("is still refused, although src/start.ts replaces Start's default protection", async () => {
    const response = await fetch(
      application.origin + "/_serverFn/" + serverFunctionId("getConversation"),
      { headers: { origin: "https://other.invalid", "x-tsr-serverFn": "true", cookie } },
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toBe("Forbidden");
  });
});
