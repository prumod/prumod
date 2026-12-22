import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownClientAddress } from "../../support/clientAddress.js";
import { postServerFunction } from "../../support/serverFunctions.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

let application: TestApplication;

beforeAll(async () => {
  application = await createTestApplication(0, undefined, "demo");
});

afterAll(async () => {
  await application?.close();
}, 60_000);

/** Sends the requests in batches of ten: all at once overloads the local Worker. */
async function sendInBatches(count: number, send: () => Promise<Response>) {
  return Array.from({ length: count / 10 }).reduce<Promise<Response[]>>(
    async (previous) => [
      ...(await previous),
      ...(await Promise.all(Array.from({ length: 10 }, send))),
    ],
    Promise.resolve([]),
  );
}

const withStatus = (responses: readonly Response[], status: number) =>
  responses.filter((response) => response.status === status);

// Through the compiled Worker and its rate limit bindings, with the caps the cloud stages use.
describe("request rate limits", () => {
  it("caps 100 guest sign-ins from one client at ten per minute", async () => {
    const responses = await sendInBatches(100, () =>
      postServerFunction(application, "signInAsGuest", { data: { role: "user" } }),
    );

    const refused = withStatus(responses, 429);

    expect(withStatus(responses, 200)).toHaveLength(10);
    expect(refused).toHaveLength(90);
    expect(new Set(refused.map((response) => response.headers.get("Retry-After")))).toEqual(
      new Set(["60"]),
    );
  }, 60_000);

  it("caps session reads at sixty per minute, for each client apart", async () => {
    const readSession = (clientAddress: Record<string, string>) =>
      fetch(application.origin + "/api/auth/get-session", { headers: clientAddress });

    const client = ownClientAddress();
    const responses = await sendInBatches(70, () => readSession(client));

    expect(withStatus(responses, 200)).toHaveLength(60);
    expect(withStatus(responses, 429)).toHaveLength(10);
    expect((await readSession(ownClientAddress())).status).toBe(200);
  }, 60_000);
});
