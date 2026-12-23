import { lisbonDate, secondsUntilNextLisbonDay } from "@prumod/shared/lisbon";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DiscoveryView, viewDtoOf } from "../../../src/shared/modules/discovery/discovery.js";
import { postServerFunction, signInAsGuest } from "../../support/serverFunctions.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

// Typical test, through the compiled Worker: the refusal of the assistant's daily limit names the
// seconds until the Lisbon day ends, when the count starts again, not a fixed 24 hours.

let application: TestApplication;

beforeAll(async () => {
  application = await createTestApplication(0, undefined, "development");
});

afterAll(async () => {
  await application?.close();
}, 60_000);

it("tells the person to come back when the next Lisbon day starts", async () => {
  const { cookie } = await signInAsGuest(application, "administrator");

  // The Worker is another process with the real time, which this process's clock may not show.
  const databaseNow = async () => {
    const { rows } = await application.db.execute<{ ms: string }>(
      sql`SELECT (extract(epoch FROM clock_timestamp()) * 1000)::text AS ms`,
    );

    return new Date(Number(rows[0]!.ms));
  };

  const before = await databaseNow();

  await application.db.execute(sql`
    INSERT INTO assistant_usage (company_id, user_id, day, requests)
    SELECT (SELECT id FROM company LIMIT 1), id, ${lisbonDate(before)}::date, 1000 FROM "user"`);

  const response = await postServerFunction(application, "sendMessage", {
    cookie,
    data: { text: "o que há hoje?", view: viewDtoOf(DiscoveryView.initial()), position: 1 },
  });

  const after = await databaseNow();
  const retryAfter = Number(response.headers.get("Retry-After"));

  expect(response.status).toBe(429);
  expect(retryAfter).toBeLessThanOrEqual(secondsUntilNextLisbonDay(before));
  expect(retryAfter).toBeGreaterThanOrEqual(secondsUntilNextLisbonDay(after));
}, 60_000);
