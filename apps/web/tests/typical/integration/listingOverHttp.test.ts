import { request as playwrightRequest, type APIRequestContext } from "@playwright/test";
import { PlaceCatalogue } from "@prumod/shared/places";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleCompanyRepository } from "../../../src/shared/modules/company/company.server.js";
import {
  DrizzleLoteRepository,
  DrizzleRecolhaRepository,
  seedDiscoveryInto,
} from "../../../src/shared/modules/discovery/discovery.server.js";
import {
  discoverySearchSchema,
  ListLotesUseCase,
} from "../../../src/shared/modules/discovery/discovery.js";
import { serverFunctionId } from "../../support/serverFunctions.js";
import { signInWithFakeGoogle } from "../../support/testAuth.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

const ana = { sub: "google-ana", email: "ana@exemplo.test", emailVerified: true, name: "Ana" };
const rui = { sub: "google-rui", email: "rui@exemplo.test", emailVerified: true, name: "Rui" };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const day = 86_400_000;

let application: TestApplication;
let api: APIRequestContext;
let anaCookie: string;
let ruiCookie: string;

async function addPerson(person: typeof ana, userId: string, approved: boolean) {
  await application.db.execute(sql`
    INSERT INTO "user" (id, name, email, "emailVerified")
    VALUES (${userId}, ${person.name}, ${person.email}, true)`);
  await application.db.execute(sql`
    INSERT INTO account (id, "accountId", "providerId", "userId")
    VALUES (${"account-" + userId}, ${person.sub}, 'google', ${userId})`);

  if (approved)
    await application.db.execute(sql`
      INSERT INTO user_access (user_id, administrator, approved, status, company_id)
      VALUES (${userId}, false, true, 'approved', (SELECT id FROM company LIMIT 1))`);

  const cookies = await signInWithFakeGoogle(api, application.origin, person);

  return cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
}

beforeAll(async () => {
  application = await createTestApplication();
  api = await playwrightRequest.newContext();
  await seedDiscoveryInto(application.db, "local", new Date());
  anaCookie = await addPerson(ana, "user-ana", true);
  ruiCookie = await addPerson(rui, "user-rui", false);
}, 240_000);

afterAll(async () => {
  await api?.dispose();
  await application?.close();
});

type Range = { readonly from: string; readonly to: string };

type SerovalNode =
  | { readonly t: 1; readonly s: string }
  | {
      readonly t: 10;
      readonly i: number;
      readonly p: { readonly k: readonly string[]; readonly v: readonly SerovalNode[] };
      readonly o: 0;
    };

const text = (s: string): SerovalNode => ({ t: 1, s });

const record = (i: number, fields: Readonly<Record<string, SerovalNode>>): SerovalNode => ({
  t: 10,
  i,
  p: { k: Object.keys(fields), v: Object.values(fields) },
  o: 0,
});

function listLotes(cookie: string, publicationDate?: Range) {
  const search: Readonly<Record<string, SerovalNode>> = publicationDate
    ? {
        publicationDate: record(2, {
          from: text(publicationDate.from),
          to: text(publicationDate.to),
        }),
      }
    : {};

  const url = new URL(application.origin + "/_serverFn/" + serverFunctionId("listLotes"));

  url.searchParams.set(
    "payload",
    JSON.stringify({ t: record(0, { data: record(1, search) }), f: 127, m: [] }),
  );

  return fetch(url, {
    headers: {
      origin: application.origin,
      "x-tsr-serverFn": "true",
      "accept-encoding": "identity",
      cookie,
    },
  });
}

async function expectedListing(publicationDate: Range) {
  const { rows } = await application.db.execute<{ id: string }>(sql`SELECT id FROM company`);
  const company = await new DrizzleCompanyRepository(application.db).get(rows[0]!.id);

  if (!company) throw new Error("No company was seeded.");

  const listed = await new ListLotesUseCase({
    lotes: new DrizzleLoteRepository(application.db),
    recolhas: new DrizzleRecolhaRepository(application.db),
    places: PlaceCatalogue.caop2025(),
  }).execute({ company, now: new Date() }, discoverySearchSchema.parse({ publicationDate }));

  return {
    profile: company.profile(),
    list: listed.match({ ok: (list) => list, err: (error: never) => error }),
  };
}

const dateOf = (offset: number) => new Date(Date.now() + offset * day).toISOString().slice(0, 10);

describe("the lote listing over HTTP", () => {
  it("is plain JSON equal to what the use case returns", async () => {
    const range = { from: dateOf(-30), to: dateOf(0) };
    const response = await listLotes(anaCookie, range);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("x-tss-serialized")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toMatch(uuid);

    const body: unknown = await response.json();
    const expected = await expectedListing(range);

    expect(expected.list.count).toBeGreaterThan(10);
    expect(expected.list.recolhas.length).toBeGreaterThan(0);
    expect(body).toStrictEqual(expected);
  });

  it.each([
    ["a person with no session", () => "", 401, "Sem sessão iniciada."],
    ["a person not yet approved", () => ruiCookie, 403, "Acesso não aprovado."],
  ])("refuses %s with a thrown response", async (_who, cookie, status, message) => {
    const response = await listLotes(cookie());

    expect(response.status).toBe(status);
    expect(response.headers.get("x-tss-raw")).toBe("thrown");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toMatch(uuid);
    expect(await response.json()).toStrictEqual({ error: message });
  });

  it("carries the session cookie that the request refreshes", async () => {
    await application.db.execute(sql`
      UPDATE session SET "expiresAt" = now() + interval '1 day' WHERE "userId" = 'user-ana'`);

    const response = await listLotes(anaCookie);

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toContainEqual(
      expect.stringContaining("session_token="),
    );
  });

  it("logs a failure once, under the server function's name", async () => {
    await application.db.execute(sql`ALTER TABLE lote RENAME TO lote_away`);

    const response = await listLotes(anaCookie);
    const requestId = response.headers.get("x-request-id") ?? "";

    expect(requestId).toMatch(uuid);
    expect(await response.text()).toContain("Request failed. Try again.");
    await expect
      .poll(() =>
        application
          .output()
          .split("\n")
          .filter((line) => line.includes(requestId) && line.includes('"event":"request_failed"')),
      )
      .toStrictEqual([expect.stringContaining('"operation":"listLotes"')]);

    await application.db.execute(sql`ALTER TABLE lote_away RENAME TO lote`);
  });
});
