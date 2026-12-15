import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { guestIdentities } from "@prumod/auth";
import { sql } from "drizzle-orm";
import { afterAll, expect } from "vitest";
import { feature } from "../../../../../features/access/sign-in-as-guest.feature";
import { createTestApplication } from "../../support/testSupport.js";
import type { TestApplication } from "../../support/testSupport.js";

// High-value backend E2E tests of the guest sign-in: the compiled Worker answers real HTTP
// requests on a disposable database, once as local development and once as the test environment,
// whose APP_ENV is not development like the cloud stages'. The guard's production and non-loopback
// cases are pure configuration, checked in apps/web/src/config.server.test.ts.
//
// Run `bun run build` first: the test Worker serves apps/web/dist.

type Role = keyof typeof guestIdentities;

const roleByLabel = { administrador: "administrator", utilizador: "user" } as const;

let development: TestApplication | undefined;
let testEnvironment: TestApplication | undefined;

/** The id of the compiled server function, from the table the build writes into server.js. */
function serverFunctionId(functionName: string) {
  const bundle = readFileSync(
    fileURLToPath(new URL("../../../dist/server/server.js", import.meta.url)),
    "utf8",
  );

  const found = [
    ...bundle.matchAll(/"([0-9a-f]{64})": \{\s*functionName: "(\w+)_createServerFn_handler"/g),
  ].find((each) => each[2] === functionName);

  if (!found) throw new Error(`The build has no server function «${functionName}».`);

  return found[1]!;
}

// The body the browser's server-function client sends for `{ data: { role } }`: seroval's JSON of
// two plain objects and one string.
function guestPayload(role: Role) {
  return JSON.stringify({
    t: {
      t: 10,
      i: 0,
      p: {
        k: ["data"],
        v: [{ t: 10, i: 1, p: { k: ["role"], v: [{ t: 1, s: role }] }, o: 0 }],
      },
      o: 0,
    },
    f: 127,
    m: [],
  });
}

/** Signs in as the guest the way the browser's «Entrar como convidado» does. */
async function signInAsGuest(application: TestApplication, role: Role) {
  const response = await fetch(
    application.origin + "/_serverFn/" + serverFunctionId("signInAsGuest"),
    {
      method: "POST",
      headers: {
        origin: application.origin,
        "content-type": "application/json",
        "x-tsr-serverFn": "true",
      },
      body: guestPayload(role),
    },
  );

  const cookie = response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0]!)
    .join("; ");

  return { response, cookie };
}

async function sessionEmail(application: TestApplication, cookie: string) {
  const response = await application.request("/api/auth/get-session", cookie);
  // SAFETY: better-auth's get-session answers null or a session with its user; each field read
  // below is optional, so another shape reads as no session.
  const session = (await response.json()) as { user?: { email?: string } } | null;

  return session?.user?.email;
}

async function accessOf(application: TestApplication, email: string) {
  const { rows } = await application.db.execute<{ status: string; administrator: boolean }>(sql`
    SELECT user_access.status, user_access.administrator
    FROM user_access JOIN "user" ON "user".id = user_access.user_id
    WHERE "user".email = ${email}`);

  return rows[0];
}

async function developmentApplication() {
  development ??= await createTestApplication(0, undefined, "development");
  await development.reset();

  return development;
}

function expectAccess(
  access: { status: string; administrator: boolean } | undefined,
  role: string,
) {
  expect(access).toEqual({
    status: "approved",
    administrator: role === "de administrador",
  });
}

feature
  .scenario("No desenvolvimento local, o convidado entra com o acesso que escolheu")
  .given("que a aplicação corre no desenvolvimento local")(async () => ({
    application: await developmentApplication(),
  }))
  .when("se entra como convidado <acesso>")(async ({ application }, { rawExample }) => {
    // SAFETY: the examples name only the two keys of roleByLabel.
    const role = roleByLabel[rawExample["acesso"] as keyof typeof roleByLabel];

    return { application, role, ...(await signInAsGuest(application, role)) };
  })
  .then("o convidado tem sessão iniciada")(async ({ application, role, response, cookie }) => {
    // result verification
    expect(response.status).toBe(200);
    expect(await sessionEmail(application, cookie)).toBe(guestIdentities[role].email);

    return { application, role };
  })
  .and("o acesso do convidado é «aprovado» e <papel>")(
    async ({ application, role }, { rawExample }) => {
      // state verification
      expectAccess(await accessOf(application, guestIdentities[role].email), rawExample["papel"]!);
    },
  )
  .scenario("O convidado administrador passa a ser o administrador, e o anterior continua aprovado")
  .given("que a aplicação corre no desenvolvimento local")(async () => ({
    application: await developmentApplication(),
  }))
  .and("que a Helena é a administradora, com o acesso aprovado")(async ({ application }) => {
    await application.db.execute(sql`
      INSERT INTO "user" (id, name, email, "emailVerified")
      VALUES ('user-helena', 'Helena', 'helena@exemplo.test', true)`);
    await application.db.execute(sql`
      INSERT INTO user_access (user_id, administrator, approved, status, company_id)
      VALUES ('user-helena', true, true, 'approved', (SELECT id FROM company LIMIT 1))`);

    return { application };
  })
  .when("se entra como convidado administrador")(async ({ application }) => {
    const { response } = await signInAsGuest(application, "administrator");

    expect(response.status).toBe(200);

    return { application };
  })
  .then("o acesso do convidado é «aprovado» e de administrador")(async ({ application }) => {
    // state verification
    expectAccess(
      await accessOf(application, guestIdentities.administrator.email),
      "de administrador",
    );

    return { application };
  })
  .and("o acesso da Helena é «aprovado» e sem ser administrador")(async ({ application }) => {
    // state verification
    expectAccess(await accessOf(application, "helena@exemplo.test"), "sem ser administrador");
  })
  .scenario("Fora do desenvolvimento local, ninguém entra como convidado")
  .given(
    "que a aplicação corre nos testes automáticos, como nos estágios cloud fora do desenvolvimento local",
  )(async () => {
    testEnvironment ??= await createTestApplication();

    return { application: testEnvironment };
  })
  .when("se pede para entrar como convidado administrador")(async ({ application }) => ({
    application,
    ...(await signInAsGuest(application, "administrator")),
  }))
  .then("o pedido é recusado como inexistente")(async ({ application, response, cookie }) => {
    // result verification
    expect(response.status).toBe(404);

    return { application, cookie };
  })
  .and("ninguém tem sessão iniciada")(async ({ application, cookie }) => {
    // result and state verification: no session cookie, no guest person, no session row
    expect(await sessionEmail(application, cookie)).toBeUndefined();

    const { rows } = await application.db.execute(sql`
      SELECT 1 FROM "user" WHERE email LIKE '%@prumod.invalid'
      UNION ALL SELECT 1 FROM session`);

    expect(rows).toHaveLength(0);
  })
  // Creating a database, and starting the compiled Worker, take longer than a unit test's default.
  .run({ timeout: 240_000 });

afterAll(async () => {
  await development?.close();
  await testEnvironment?.close();
}, 60_000);
