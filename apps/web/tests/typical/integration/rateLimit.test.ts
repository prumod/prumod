import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { postServerFunction } from "../../support/serverFunctions.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

let application: TestApplication;

beforeAll(async () => {
  application = await createTestApplication(0, undefined, "demo");
});

afterAll(async () => {
  await application?.close();
}, 60_000);

describe("request rate limits", () => {
  it("caps 100 guest sign-ins from one client at ten per minute", async () => {
    await application.reset();

    const responses = await Array.from({ length: 10 }).reduce<Promise<Response[]>>(
      async (previous) => [
        ...(await previous),
        ...(await Promise.all(
          Array.from({ length: 10 }, () =>
            postServerFunction(application, "signInAsGuest", { data: { role: "user" } }),
          ),
        )),
      ],
      Promise.resolve([]),
    );

    expect(responses.filter((response) => response.status === 200)).toHaveLength(10);

    const refused = responses.filter((response) => response.status === 429);
    expect(refused).toHaveLength(90);
    expect(refused.every((response) => Number(response.headers.get("Retry-After")) > 0)).toBe(true);
  }, 60_000);
});
