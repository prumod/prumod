import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@prumod/db";
import { Log } from "@prumod/shared/log";
import { createDisposableDatabase } from "../support/disposableDatabase.ts";
import type { DisposableDatabase } from "../support/disposableDatabase.ts";
import { loadConfig } from "../../src/config/loadConfig.ts";
import type { AssistantStage } from "../../src/config/loadConfig.ts";
import { assertionHeader, createHandler } from "../../src/http/createHandler.ts";

// The handler is called directly, with no socket, against a disposable database it reads as
// cairn_assistant. Keys are generated in memory; no live key is used.

const now = new Date("2026-12-10T12:00:00Z");
const nowSeconds = now.getTime() / 1000;
const origin = "https://assistant.invalid";

const stageKeys = {
  testing: generateKeyPairSync("ed25519"),
  production: generateKeyPairSync("ed25519"),
};

const audiences = {
  testing: "assistant-origin-testing",
  production: "assistant-origin-production",
} as const;

// Each stage's config names its own login, which loadConfig requires. The handler reads through
// cairn_assistant directly, as that login would after inheriting it; the config URL is not connected to.
const databaseLogins = {
  testing: "assistant_testing",
  production: "assistant_production",
} as const;

const configFor = (stage: AssistantStage) =>
  loadConfig({
    ASSISTANT_STAGE: stage,
    ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: stageKeys[stage].publicKey
      .export({ type: "spki", format: "pem" })
      .toString(),
    ASSISTANT_DATABASE_URL: `postgres://${databaseLogins[stage]}@example.invalid/cairn`,
  });

const handlerFor = (stage: AssistantStage) =>
  createHandler(configFor(stage), {
    now: () => now,
    db: createDb({ DATABASE_URL: database.urlAs("cairn_assistant") }),
    log: new Log(),
  });

const sha256Hex = (body: string) => createHash("sha256").update(body).digest("hex");

type Claims = {
  aud: string;
  sid: string;
  method: string;
  path: string;
  bodyDigest: string;
  exp: number;
};

const sign_ = (claims: Claims, stage: AssistantStage = "testing") => {
  const body = Buffer.from(JSON.stringify(claims));
  const signature = sign(null, body, stageKeys[stage].privateKey);

  return `${body.toString("base64url")}.${signature.toString("base64url")}`;
};

type Fixture = { sid: string; conversationId: string; userId: string };

let database: DisposableDatabase;

beforeAll(async () => {
  database = await createDisposableDatabase();
});

afterAll(async () => {
  await database?.close();
});

// A person with a session, a company, access and a conversation; each option breaks one link.
const seed = async (
  options: {
    sessionExpiresAt?: string;
    accessStatus?: "approved" | "pending" | "revoked" | "none";
    conversation?: "owned" | "someoneElses" | "otherCompany" | "none";
  } = {},
): Promise<Fixture> => {
  const {
    sessionExpiresAt = "2026-12-10 13:00:00",
    accessStatus = "approved",
    conversation = "owned",
  } = options;

  const userId = randomUUID();
  const otherUserId = randomUUID();
  const companyId = randomUUID();
  const otherCompanyId = randomUUID();
  const sid = randomUUID();
  const conversationId = randomUUID();
  const { admin } = database;

  await admin.query(
    `INSERT INTO "user" ("id", "name", "email") VALUES ($1, 'A', $2), ($3, 'B', $4)`,
    [userId, `${userId}@example.invalid`, otherUserId, `${otherUserId}@example.invalid`],
  );
  await admin.query(
    `INSERT INTO "company" ("name", "morada", "location_label", "latitude", "longitude", "id")
     VALUES ('C', 'M', 'L', 39.7, -8.8, $1), ('C', 'M', 'L', 39.7, -8.8, $2)`,
    [companyId, otherCompanyId],
  );
  await admin.query(
    `INSERT INTO "session" ("id", "expiresAt", "token", "userId") VALUES ($1, $2, $3, $4)`,
    [sid, sessionExpiresAt, randomUUID(), userId],
  );

  if (accessStatus !== "none")
    await admin.query(
      `INSERT INTO "user_access" ("user_id", "approved", "status", "company_id") VALUES ($1, $2, $3, $4)`,
      [userId, accessStatus === "approved", accessStatus, companyId],
    );

  if (conversation !== "none")
    await admin.query(
      `INSERT INTO "conversation" ("id", "company_id", "owner_user_id") VALUES ($1, $2, $3)`,
      [
        conversationId,
        conversation === "otherCompany" ? otherCompanyId : companyId,
        conversation === "someoneElses" ? otherUserId : userId,
      ],
    );

  return { sid, conversationId, userId };
};

const claimsFor = (fixture: Fixture, overrides: Partial<Claims> = {}): Claims => ({
  aud: audiences.testing,
  sid: fixture.sid,
  method: "GET",
  path: `/v1/conversations/${fixture.conversationId}`,
  bodyDigest: sha256Hex(""),
  exp: nowSeconds + 60,
  ...overrides,
});

const get = (path: string, token?: string) =>
  new Request(origin + path, {
    method: "GET",
    headers: token === undefined ? {} : { [assertionHeader]: token },
  });

const conversationPath = (fixture: Fixture) => `/v1/conversations/${fixture.conversationId}`;

const unauthorized = { status: 401, body: { error: "unauthorized" } };
const notFound = { status: 404, body: { error: "not_found" } };

const outcome = async (response: Response) => ({
  status: response.status,
  body: await response.json(),
});

describe("the assistant origin handler", () => {
  it("serves the header of an owned conversation to a valid assertion", async () => {
    const fixture = await seed();

    const response = await handlerFor("testing")(
      get(conversationPath(fixture), sign_(claimsFor(fixture))),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: fixture.conversationId,
      companyId: expect.any(String),
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
  });

  it("serves a GET whose content-length is zero, spelled with leading zeros", async () => {
    const fixture = await seed();

    const response = await handlerFor("testing")(
      new Request(origin + conversationPath(fixture), {
        method: "GET",
        headers: { [assertionHeader]: sign_(claimsFor(fixture)), "content-length": "00" },
      }),
    );

    expect(response.status).toBe(200);
  });

  describe("refuses before any other work", () => {
    it("refuses a request without the assertion header", async () => {
      const fixture = await seed();

      expect(await outcome(await handlerFor("testing")(get(conversationPath(fixture))))).toEqual(
        unauthorized,
      );
    });

    it.each([
      ["an expired assertion", (fixture: Fixture) => claimsFor(fixture, { exp: nowSeconds })],
      ["a wrong audience", (fixture: Fixture) => claimsFor(fixture, { aud: audiences.production })],
      [
        "a wrong path",
        (fixture: Fixture) => claimsFor(fixture, { path: "/v1/conversations/other" }),
      ],
      ["a wrong method", (fixture: Fixture) => claimsFor(fixture, { method: "POST" })],
      [
        "a wrong body digest",
        (fixture: Fixture) => claimsFor(fixture, { bodyDigest: sha256Hex("x") }),
      ],
    ])("refuses %s", async (_name, claims) => {
      const fixture = await seed();

      const response = await handlerFor("testing")(
        get(conversationPath(fixture), sign_(claims(fixture))),
      );

      expect(await outcome(response)).toEqual(unauthorized);
    });

    it("refuses a payload whose expiry was extended under the original signature, though its session is real", async () => {
      const fixture = await seed();
      const [, signature] = sign_(claimsFor(fixture)).split(".");

      const forged = Buffer.from(
        JSON.stringify(claimsFor(fixture, { exp: nowSeconds + 10 * 86_400 })),
      ).toString("base64url");

      const response = await handlerFor("testing")(
        get(conversationPath(fixture), `${forged}.${signature}`),
      );

      expect(await outcome(response)).toEqual(unauthorized);
    });

    it("refuses a GET that declares a body, whose bytes the origin is never given", async () => {
      const fixture = await seed();

      const response = await handlerFor("testing")(
        new Request(origin + conversationPath(fixture), {
          method: "GET",
          headers: { [assertionHeader]: sign_(claimsFor(fixture)), "content-length": "1" },
        }),
      );

      expect(await outcome(response)).toEqual(unauthorized);
    });

    it("refuses a GET sent with transfer-encoding, whose bytes the origin is never given", async () => {
      const fixture = await seed();

      const response = await handlerFor("testing")(
        new Request(origin + conversationPath(fixture), {
          method: "GET",
          headers: { [assertionHeader]: sign_(claimsFor(fixture)), "transfer-encoding": "chunked" },
        }),
      );

      expect(await outcome(response)).toEqual(unauthorized);
    });

    it("refuses a body that differs from the signed digest, and passes the signed one to the route", async () => {
      const fixture = await seed();

      const post = (token: string) =>
        new Request(origin + conversationPath(fixture), {
          method: "POST",
          headers: { [assertionHeader]: token },
          body: "payload",
        });

      const signedFor = (body: string) =>
        sign_(claimsFor(fixture, { method: "POST", bodyDigest: sha256Hex(body) }));

      expect(await outcome(await handlerFor("testing")(post(signedFor("original"))))).toEqual(
        unauthorized,
      );
      // POST has no route, so a valid assertion for the sent body reaches the 404.
      expect(await outcome(await handlerFor("testing")(post(signedFor("payload"))))).toEqual(
        notFound,
      );
    });

    it("refuses a token the testing key signed for the testing audience at the production handler", async () => {
      const fixture = await seed();

      const response = await handlerFor("production")(
        get(conversationPath(fixture), sign_(claimsFor(fixture, { aud: audiences.testing }))),
      );

      expect(await outcome(response)).toEqual(unauthorized);
    });

    it("refuses the production audience signed by the testing key at the production handler", async () => {
      const fixture = await seed();

      const response = await handlerFor("production")(
        get(
          conversationPath(fixture),
          sign_(claimsFor(fixture, { aud: audiences.production }), "testing"),
        ),
      );

      expect(await outcome(response)).toEqual(unauthorized);
    });

    it("accepts the production key and audience at the production handler", async () => {
      const fixture = await seed();

      const response = await handlerFor("production")(
        get(
          conversationPath(fixture),
          sign_(claimsFor(fixture, { aud: audiences.production }), "production"),
        ),
      );

      expect(response.status).toBe(200);
    });

    it("answers an unknown path with a valid assertion 404, and with an invalid one 401", async () => {
      const fixture = await seed();
      const path = "/v1/unknown";
      const valid = sign_(claimsFor(fixture, { path }));
      const invalid = sign_(claimsFor(fixture, { path, exp: nowSeconds }));

      expect(await outcome(await handlerFor("testing")(get(path, valid)))).toEqual(notFound);
      expect(await outcome(await handlerFor("testing")(get(path, invalid)))).toEqual(unauthorized);
    });
  });

  describe("re-checks the person against the database", () => {
    it("refuses an unknown session", async () => {
      const fixture = await seed();

      const response = await handlerFor("testing")(
        get(conversationPath(fixture), sign_(claimsFor(fixture, { sid: randomUUID() }))),
      );

      expect(await outcome(response)).toEqual(unauthorized);
    });

    it("refuses an expired session", async () => {
      const fixture = await seed({ sessionExpiresAt: "2026-12-10 11:00:00" });

      const response = await handlerFor("testing")(
        get(conversationPath(fixture), sign_(claimsFor(fixture))),
      );

      expect(await outcome(response)).toEqual(unauthorized);
    });

    it.each(["none", "pending", "revoked"] as const)(
      "refuses a person whose access is %s",
      async (accessStatus) => {
        const fixture = await seed({ accessStatus });

        const response = await handlerFor("testing")(
          get(conversationPath(fixture), sign_(claimsFor(fixture))),
        );

        expect(await outcome(response)).toEqual(unauthorized);
      },
    );

    it("answers a conversation of someone else and a missing one with the same 404", async () => {
      const foreign = await seed({ conversation: "someoneElses" });
      const missing = await seed({ conversation: "none" });

      const foreignResponse = await handlerFor("testing")(
        get(conversationPath(foreign), sign_(claimsFor(foreign))),
      );

      const missingResponse = await handlerFor("testing")(
        get(conversationPath(missing), sign_(claimsFor(missing))),
      );

      expect(await outcome(foreignResponse)).toEqual(notFound);
      expect(await outcome(missingResponse)).toEqual(notFound);
    });

    it("answers a conversation the person owns in a company they are not approved for with 404", async () => {
      const fixture = await seed({ conversation: "otherCompany" });

      const response = await handlerFor("testing")(
        get(conversationPath(fixture), sign_(claimsFor(fixture))),
      );

      expect(await outcome(response)).toEqual(notFound);
    });

    it("answers a conversation id that is not a uuid with 404", async () => {
      const fixture = await seed();
      const path = "/v1/conversations/not-a-uuid";

      const response = await handlerFor("testing")(get(path, sign_(claimsFor(fixture, { path }))));

      expect(await outcome(response)).toEqual(notFound);
    });
  });

  describe("lets no cache keep an answer", () => {
    it("marks a served conversation, a refusal and a not-found no-store", async () => {
      const fixture = await seed();
      const handler = handlerFor("testing");

      const served = await handler(get(conversationPath(fixture), sign_(claimsFor(fixture))));
      const refused = await handler(get(conversationPath(fixture)));

      const missing = await handler(
        get("/v1/unknown", sign_(claimsFor(fixture, { path: "/v1/unknown" }))),
      );

      expect(
        [served, refused, missing].map((response) => response.headers.get("cache-control")),
      ).toEqual(["no-store", "no-store", "no-store"]);
    });
  });

  describe("answers without leaking what failed", () => {
    it("answers 500 without the database's message when the read throws, and logs its class", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const fixture = await seed();
      const db = createDb({ DATABASE_URL: database.urlAs("cairn_assistant") });

      vi.spyOn(db, "select").mockImplementation(() => {
        throw new Error("select failed: SELECT session.id params: synthetic-sid");
      });

      const handler = createHandler(configFor("testing"), {
        now: () => now,
        db,
        log: new Log({ stage: "testing" }),
      });

      const requestId = randomUUID();

      const askWith = (id: string) => {
        const request = get(conversationPath(fixture), sign_(claimsFor(fixture)));

        request.headers.set("x-request-id", id);

        return handler(request);
      };

      const response = await askWith(requestId);

      await askWith("not an id");

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "internal_error" });
      expect(logged.mock.calls).toEqual([
        [
          JSON.stringify({
            event: "conversation_read_failed",
            stage: "testing",
            requestId,
            errorClass: "Error",
          }),
        ],
        [
          JSON.stringify({
            event: "conversation_read_failed",
            stage: "testing",
            errorClass: "Error",
          }),
        ],
      ]);
      logged.mockRestore();
    });

    it("answers 413 when the body cannot be read in full", async () => {
      const fixture = await seed();

      const unreadable = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.error(new Error("body over the cap"));
        },
      });

      const init: RequestInit & { duplex: "half" } = {
        method: "POST",
        headers: { [assertionHeader]: sign_(claimsFor(fixture, { method: "POST" })) },
        body: unreadable,
        duplex: "half",
      };

      const response = await handlerFor("testing")(
        new Request(origin + conversationPath(fixture), init),
      );

      expect(response.status).toBe(413);
    });
  });
});
