// This folder sits outside the workspaces, so it reaches the apps and packages by path.
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../apps/assistant/tests/support/disposableDatabase";
import type { DisposableDatabase } from "../../apps/assistant/tests/support/disposableDatabase";
import { loadConfig } from "../../apps/assistant/src/config/loadConfig";
import { assertionHeader, createHandler } from "../../apps/assistant/src/http/createHandler";
import { createDb } from "../../packages/db/src/index";
import { assistantOriginStages } from "../../packages/infra/src/assistantOrigin";
import { OriginConversationNotFound } from "../../apps/web/src/pages/discovery/modules/assistant/domain/exceptions/originConversationNotFound.exception";
import { OriginUnauthorized } from "../../apps/web/src/pages/discovery/modules/assistant/domain/exceptions/originUnauthorized.exception";
import { AssistantOriginClient } from "../../apps/web/src/pages/discovery/modules/assistant/infra/outgoing/assistantOrigin/AssistantOriginClient.server";

// Typical test (risk decision, #394): the web Worker's origin client signs a request that the REAL
// assistant origin handler (its real assertion check and its reads as cairn_assistant, on the
// disposable database) accepts, and that handler refuses a request whose assertion does not match
// it. The transport is a function call into the handler, as in the assistant's own handler tests;
// the Access service token's headers are checked on the request that crosses it. It sits at the
// repository root because apps/web and apps/assistant never import each other. Keys are generated
// in memory; no live key exists here.

const stage = assistantOriginStages.testing;
const now = new Date("2026-12-10T12:00:00Z");
const accessClientId = "access-client-id.test";
const accessClientSecret = "access-client-secret-test";

const pemOf = (pair: ReturnType<typeof generateKeyPairSync>) =>
  pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();

const workerKeys = generateKeyPairSync("ed25519");

let database: DisposableDatabase;
let handler: (request: Request) => Promise<Response>;

beforeAll(async () => {
  database = await createDisposableDatabase();

  handler = createHandler(
    loadConfig({
      ASSISTANT_STAGE: "testing",
      ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: workerKeys.publicKey
        .export({ type: "spki", format: "pem" })
        .toString(),
      ASSISTANT_DATABASE_URL: "postgres://assistant_testing@example.invalid/cairn",
    }),
    { now: () => now, db: createDb({ DATABASE_URL: database.urlAs("cairn_assistant") }) },
  );
});

afterAll(async () => {
  await database?.close();
});

type Person = { sessionId: string; conversationId: string };

// An approved person with a live session and their conversation (a person has one per company).
const seedPerson = async (
  options: { approved?: boolean; sessionExpiresAt?: string } = {},
): Promise<Person> => {
  const { approved = true, sessionExpiresAt = "2026-12-10 13:00:00+00" } = options;
  const { admin } = database;
  const userId = randomUUID();
  const companyId = randomUUID();
  const sessionId = randomUUID();
  const conversationId = randomUUID();

  await admin.query(`INSERT INTO "user" ("id", "name", "email") VALUES ($1, 'A', $2)`, [
    userId,
    `${userId}@example.invalid`,
  ]);
  await admin.query(
    `INSERT INTO "company" ("id", "name", "morada", "location_label", "latitude", "longitude")
     VALUES ($1, 'C', 'M', 'L', 39.7, -8.8)`,
    [companyId],
  );
  await admin.query(
    `INSERT INTO "session" ("id", "expiresAt", "token", "userId") VALUES ($1, $2, $3, $4)`,
    [sessionId, sessionExpiresAt, randomUUID(), userId],
  );
  await admin.query(
    `INSERT INTO "user_access" ("user_id", "approved", "status", "company_id") VALUES ($1, $2, $3, $4)`,
    [userId, approved, approved ? "approved" : "pending", companyId],
  );

  await admin.query(
    `INSERT INTO "conversation" ("id", "company_id", "owner_user_id") VALUES ($1, $2, $3)`,
    [conversationId, companyId, userId],
  );

  return { sessionId, conversationId };
};

type Transport = (request: Request) => Request;

// The Worker's client as the composition root builds it, with the handler as its network.
const clientFor = (
  options: { privateKeyPem?: string; audience?: string; tamper?: Transport } = {},
) => {
  const crossed: Request[] = [];

  const client = new AssistantOriginClient(
    {
      hostname: stage.hostname,
      audience: options.audience ?? stage.audience,
      accessClientId,
      accessClientSecret,
      privateKey: options.privateKeyPem ?? pemOf(workerKeys),
    },
    async (request) => {
      crossed.push(request);

      return handler(options.tamper === undefined ? request : options.tamper(request));
    },
  );

  return { client, crossed };
};

const read = (person: Person, client: AssistantOriginClient, at: Date = now) =>
  client.readConversationHeader({
    sessionId: person.sessionId,
    conversationId: person.conversationId,
    now: at,
  });

const withPath =
  (path: string): Transport =>
  (request) =>
    new Request(new URL(path, request.url), request);

const withAssertion =
  (change: (token: string) => string): Transport =>
  (request) => {
    const headers = new Headers(request.headers);

    headers.set(assertionHeader, change(headers.get(assertionHeader) ?? ""));

    return new Request(request, { headers });
  };

describe("the Worker's origin client against the real assistant origin handler", () => {
  it("gets the header of the person's own conversation, signed with the Access service token", async () => {
    const person = await seedPerson();
    const { client, crossed } = clientFor();

    const result = await read(person, client);

    // result verification
    expect(result.isOk && result.value).toEqual({
      id: person.conversationId,
      companyId: expect.any(String),
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    // communication verification: the request the Worker sent to the tunnel's hostname
    expect(crossed.map((request) => request.url)).toEqual([
      `https://${stage.hostname}/v1/conversations/${person.conversationId}`,
    ]);

    expect(crossed[0]?.headers.get("CF-Access-Client-Id")).toBe(accessClientId);
    expect(crossed[0]?.headers.get("CF-Access-Client-Secret")).toBe(accessClientSecret);
  });

  it("is told a conversation of another person is not found", async () => {
    const person = await seedPerson();
    const other = await seedPerson();

    const result = await clientFor().client.readConversationHeader({
      sessionId: person.sessionId,
      conversationId: other.conversationId,
      now,
    });

    // result verification
    expect(!result.isOk && result.error).toBeInstanceOf(OriginConversationNotFound);
  });

  it.each([
    ["an expired session", { sessionExpiresAt: "2026-12-10 11:00:00+00" }],
    ["a person whose access is not approved", { approved: false }],
  ])("is told it is unauthorized for %s", async (_name, options) => {
    const person = await seedPerson(options);

    const result = await read(person, clientFor().client);

    // result verification
    expect(!result.isOk && result.error).toBeInstanceOf(OriginUnauthorized);
  });

  describe("a request whose assertion does not match what the origin receives is refused", () => {
    it("when the path differs from the one that was signed", async () => {
      const person = await seedPerson();

      const result = await read(
        person,
        clientFor({ tamper: withPath(`/v1/conversations/${randomUUID()}`) }).client,
      );

      // result verification
      expect(!result.isOk && result.error).toBeInstanceOf(OriginUnauthorized);
    });

    it("when the signed claims were changed under the original signature", async () => {
      const person = await seedPerson();
      const other = await seedPerson();

      const swapSession = withAssertion((token) => {
        const [body, signature] = token.split(".");

        const claims = JSON.parse(Buffer.from(body ?? "", "base64url").toString("utf8"));

        const forged = Buffer.from(JSON.stringify({ ...claims, sid: other.sessionId })).toString(
          "base64url",
        );

        return `${forged}.${signature}`;
      });

      const result = await read(person, clientFor({ tamper: swapSession }).client);

      // result verification
      expect(!result.isOk && result.error).toBeInstanceOf(OriginUnauthorized);
    });

    it("when its minute has passed (the Worker's clock is behind the origin's)", async () => {
      const person = await seedPerson();

      const result = await read(person, clientFor().client, new Date(now.getTime() - 120_000));

      // result verification
      expect(!result.isOk && result.error).toBeInstanceOf(OriginUnauthorized);
    });

    it("when it is signed with a key other than the stage's", async () => {
      const person = await seedPerson();

      const result = await read(
        person,
        clientFor({ privateKeyPem: pemOf(generateKeyPairSync("ed25519")) }).client,
      );

      // result verification
      expect(!result.isOk && result.error).toBeInstanceOf(OriginUnauthorized);
    });

    it("when it names the other stage's audience", async () => {
      const person = await seedPerson();

      const result = await read(
        person,
        clientFor({ audience: assistantOriginStages.production.audience }).client,
      );

      // result verification
      expect(!result.isOk && result.error).toBeInstanceOf(OriginUnauthorized);
    });
  });
});
