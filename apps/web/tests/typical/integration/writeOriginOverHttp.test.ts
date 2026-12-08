import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { request as playwrightRequest, type APIRequestContext } from "@playwright/test";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signInWithFakeGoogle } from "../../support/testAuth.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

// Transport-level tests of the writes that need an approved session (risk gate 3, green
// mutations): the compiled Worker answers real HTTP requests, with no browser. TanStack Start has a
// same-origin check of its own that answers a plain «Forbidden» 403 to a request from another site,
// so such a request never reaches the application. What the application's guard (`approvedContext`)
// adds is the exact comparison with APP_ORIGIN: a request that reaches the Worker under another
// host name is same-origin for Start and is still foreign for the application. The tests post that
// request (the Worker answers on `localhost`, its APP_ORIGIN is `127.0.0.1`), with its Origin or,
// when it has none, its Referer, and expect the application's own JSON refusal (403) before the body
// is read, so nothing runs and nothing is stored. The send's external-Origin scenario in
// features/assistant/ask-the-assistant.feature runs a request from another site through a browser.
//
// The request has no body, as a call without data has none: Start accepts it and runs the handler,
// and a request the guard lets through ends in another status (400, for the missing input).
//
// Run `bun run build` first: the test Worker serves apps/web/dist.

const ana = { sub: "google-ana", email: "ana@exemplo.test", emailVerified: true, name: "Ana" };

let application: TestApplication;
let api: APIRequestContext;
let cookie: string;
let serverFunctionIds: ReadonlyMap<string, string>;

/** The ids of the compiled server functions, from the table the build writes into server.js. */
function serverFunctionIdsOf(bundle: string) {
  return new Map(
    [
      ...bundle.matchAll(/"([0-9a-f]{64})": \{\s*functionName: "(\w+)_createServerFn_handler"/g),
    ].map((found) => [found[2]!, found[1]!] as const),
  );
}

beforeAll(async () => {
  serverFunctionIds = serverFunctionIdsOf(
    readFileSync(fileURLToPath(new URL("../../../dist/server/server.js", import.meta.url)), "utf8"),
  );

  application = await createTestApplication();

  // Ana has signed in before and her access is approved.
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

/** The origin under which the Worker is reached by another name: same-origin for Start, foreign for the app. */
const otherName = () => application.origin.replace("127.0.0.1", "localhost");

/** A write to the compiled server function, with the origin the person's browser would name (or only a referer). */
async function post(functionName: string, from: "origin" | "referer" | "app") {
  const id = serverFunctionIds.get(functionName);

  if (id === undefined) throw new Error(`The build has no server function «${functionName}».`);

  const base = from === "app" ? application.origin : otherName();

  return fetch(base + "/_serverFn/" + id, {
    method: "POST",
    headers: {
      cookie,
      "x-tsr-serverFn": "true",
      ...(from === "referer" ? { referer: base + "/" } : { origin: base }),
    },
  });
}

async function count(table: "conversation_message" | "assistant_usage" | "context_item") {
  const { rows } = await application.db.execute<{ total: string }>(
    sql`SELECT count(*)::text AS total FROM ${sql.identifier(table)}`,
  );

  return Number(rows[0]?.total);
}

/** The application's own refusal: JSON with the sentence the person reads, not Start's plain text. */
async function expectApplicationRefusal(response: Response) {
  expect(response.status).toBe(403);
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(await response.json()).toEqual({ error: expect.any(String) });
}

describe("writes of an approved session, over HTTP", () => {
  it.each([
    ["an origin that is not APP_ORIGIN", "origin"],
    ["no Origin, only a Referer of that host", "referer"],
  ] as const)(
    "refuses sendMessage with %s: 403, no model call, nothing stored",
    async (_name, from) => {
      await expectApplicationRefusal(await post("sendMessage", from));

      // state verification: no message, no counted request, no item
      expect(await count("conversation_message")).toBe(0);
      expect(await count("assistant_usage")).toBe(0);
    },
  );

  it.each([
    ["an origin that is not APP_ORIGIN", "origin"],
    ["no Origin, only a Referer of that host", "referer"],
  ] as const)("refuses a comment with %s: 403 and no new unsent item", async (_name, from) => {
    await expectApplicationRefusal(await post("comment", from));

    // state verification
    expect(await count("context_item")).toBe(0);
  });

  it.each(["sendMessage", "comment"])(
    "lets %s past the guard with APP_ORIGIN (the refusals above are the application's check)",
    async (functionName) => {
      const response = await post(functionName, "app");

      // result verification: the body is refused later, for its content, and the session is accepted
      expect(response.status).not.toBe(403);
      expect(response.status).not.toBe(401);
    },
  );
});
