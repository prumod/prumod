import { sql } from "drizzle-orm";
import { request as playwrightRequest } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { postServerFunction, serverFunctionId } from "../../support/serverFunctions.js";
import { signInWithFakeGoogle } from "../../support/testAuth.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

// Transport-level tests of what the compiled Worker answers when a server function fails: only the
// built application has Start's own error handling and `src/start.ts` together.
//
// Run `bun run build` first: the test Worker serves apps/web/dist.

const ana = { sub: "google-ana", email: "ana@exemplo.test", emailVerified: true, name: "Ana" };

let application: TestApplication;
let cookie: string;

beforeAll(async () => {
  application = await createTestApplication();

  const api = await playwrightRequest.newContext();
  const cookies = await signInWithFakeGoogle(api, application.origin, ana);

  await api.dispose();
  cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
}, 240_000);

afterAll(async () => {
  await application?.close();
}, 60_000);

describe("a server function that fails, over HTTP", () => {
  it("answers 500 and logs the failure, with no SQL or parameter in either", async () => {
    await application.db.execute(sql`ALTER TABLE user_access RENAME TO user_access_missing`);

    const response = await postServerFunction(application, "getMyAccess", { cookie }).finally(() =>
      application.db.execute(sql`ALTER TABLE user_access_missing RENAME TO user_access`),
    );

    const requestId = response.headers.get("x-request-id");

    // result verification
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(requestId).toEqual(expect.any(String));
    expect(await response.json()).toEqual({ requestId });

    // communication verification: the log names the function and the request
    await vi.waitFor(() => expect(application.serverOutput()).toContain(requestId));
    expect(application.serverOutput()).toMatch(/request_failed[\s\S]*getMyAccess/);
    expect(application.serverOutput()).not.toMatch(/Failed query|user_access/);
  });

  it("answers 200 again once the database does", async () => {
    const response = await postServerFunction(application, "getMyAccess", { cookie });

    expect(response.status).toBe(200);
  });

  it("refuses an input its schema does not accept with 400", async () => {
    const response = await postServerFunction(application, "changeAccess", {
      cookie,
      data: { userId: "user-ana", action: "unknown" },
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "O pedido é inválido." });
  });

  it("still refuses a call from another site, for a read and for a write", async () => {
    const statuses = await Promise.all(
      (["getMyAccess", "getCompanyProfile"] as const).map(async (name) => {
        const response = await fetch(application.origin + "/_serverFn/" + serverFunctionId(name), {
          method: name === "getMyAccess" ? "POST" : "GET",
          headers: { cookie, origin: "https://outro.test", "x-tsr-serverFn": "true" },
        });

        return [response.status, await response.text()];
      }),
    );

    expect(statuses).toEqual([
      [403, "Forbidden"],
      [403, "Forbidden"],
    ]);
  });
});
