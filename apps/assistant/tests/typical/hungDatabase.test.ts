import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createDb } from "@prumod/db";
import { Log } from "@prumod/shared/log";
import { loadConfig } from "../../src/config/loadConfig.ts";
import { assertionHeader, createHandler } from "../../src/http/createHandler.ts";

let hungDatabase: Server;
let queriesReceived = 0;

beforeEach(async () => {
  queriesReceived = 0;
  hungDatabase = createServer(() => {
    queriesReceived += 1;
  }).listen(0, "127.0.0.1");
  await once(hungDatabase, "listening");
});

afterEach(async () => {
  hungDatabase.closeAllConnections();
  hungDatabase.close();
  await once(hungDatabase, "close");
});

it("answers 500 soon, after one query, when the database accepts the query and never replies", async () => {
  const now = new Date("2026-12-23T12:00:00Z");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const path = `/v1/conversations/${randomUUID()}`;

  const assertion = Buffer.from(
    JSON.stringify({
      aud: "assistant-origin-testing",
      sid: randomUUID(),
      method: "GET",
      path,
      bodyDigest: createHash("sha256").update("").digest("hex"),
      exp: now.getTime() / 1000 + 60,
    }),
  );

  const token = `${assertion.toString("base64url")}.${sign(null, assertion, privateKey).toString("base64url")}`;

  // SAFETY: a server that listens on a TCP port has an AddressInfo.
  const { port } = hungDatabase.address() as AddressInfo;

  const handle = createHandler(
    loadConfig({
      ASSISTANT_STAGE: "testing",
      ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: publicKey.export({ type: "spki", format: "pem" }).toString(),
      ASSISTANT_DATABASE_URL: "postgres://assistant_testing@example.invalid/cairn",
    }),
    {
      now: () => now,
      log: new Log({ stage: "testing" }),
      db: createDb(
        { DATABASE_URL: `postgres://user:password@db.localtest.me:${port}/cairn` },
        { queryTimeoutMs: 250 },
      ),
    },
  );

  const started = performance.now();

  const response = await handle(
    new Request(`https://assistant.invalid${path}`, { headers: { [assertionHeader]: token } }),
  );

  const elapsedMs = performance.now() - started;

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "internal_error" });
  expect(elapsedMs).toBeGreaterThanOrEqual(240);
  expect(elapsedMs).toBeLessThan(2_000);
  expect(queriesReceived).toBe(1);

  const secondStarted = performance.now();

  const secondResponse = await handle(
    new Request(`https://assistant.invalid${path}`, { headers: { [assertionHeader]: token } }),
  );

  expect(secondResponse.status).toBe(500);
  expect(performance.now() - secondStarted).toBeGreaterThanOrEqual(240);
  expect(queriesReceived).toBe(2);
});
