import { randomUUID } from "node:crypto";
import { guestIdentities } from "@prumod/auth";
import { categorias } from "@prumod/shared/categorias";
import { sql } from "drizzle-orm";
import { afterAll, expect } from "vitest";
import { feature } from "../../../../../features/access/read-only-stage.feature";
import {
  accessOf,
  guestsAndSessions,
  postServerFunction,
  postServerFunctionNames,
  sessionEmail,
  signInAsGuest,
} from "../../support/serverFunctions.js";
import { createTestApplication } from "../../support/testSupport.js";
import type { TestApplication } from "../../support/testSupport.js";

// High-value backend E2E tests of a read-only stage (testing and demo): the compiled Worker,
// configured as packages/infra/alchemy.run.ts configures those stages (READ_ONLY, no Google client,
// no bootstrap administrator), answers real HTTP requests on a disposable database. That production
// is never read-only, and keeps Google and its guest refusal, is configuration, checked in
// packages/infra/src/deployment.test.ts and apps/web/src/config.server.test.ts; the assistant's
// runtime on these stages is checked in apps/web/src/compositionRoot.server.test.ts.
//
// Run `bun run build` first: the test Worker serves apps/web/dist.

let readOnlyStage: TestApplication | undefined;

async function readOnlyApplication() {
  readOnlyStage ??= await createTestApplication(0, undefined, "readOnly");
  await readOnlyStage.reset();

  return readOnlyStage;
}

/** The server functions that sign a person in: they write the session, on every stage. */
const signInFunctions = new Set(["signInAsGuest", "getMyAccess"]);

/**
 * A valid input for the writes whose validator reads it before the handler runs; the others take
 * no input, and the handler's first step refuses them. A new write that needs an input fails the
 * scenario with a status other than 403 until it gets one here.
 */
const inputs = new Map<string, Readonly<Record<string, string>>>([
  ["changeAccess", { userId: "user-ana", action: "revoke" }],
  ["setLoteCategoria", { loteId: randomUUID(), categoria: categorias[0]!.id }],
]);

/** What a write would change: the company, the accesses, the categorias and the assistant's rows. */
async function storedState(application: TestApplication) {
  const { rows } = await application.db.execute(sql`
    SELECT
      (SELECT json_agg(company ORDER BY company::text) FROM company) AS company,
      (SELECT json_agg(company_alvara ORDER BY company_alvara::text) FROM company_alvara) AS alvara,
      (SELECT json_agg(user_access ORDER BY user_access::text) FROM user_access) AS accesses,
      (SELECT count(*) FROM lote_categoria_manual) AS categorias,
      (SELECT count(*) FROM conversation) AS conversations,
      (SELECT count(*) FROM conversation_message) AS messages,
      (SELECT count(*) FROM assistant_usage) AS usage,
      (SELECT count(*) FROM assistant_preference) AS preferences,
      (SELECT count(*) FROM context_item) AS context`);

  return rows[0];
}

feature
  .scenario("Num estágio só de leitura, o convidado entra só para ler")
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
  .when("se entra como convidado só de leitura")(async ({ application }) => ({
    application,
    ...(await signInAsGuest(application, "user")),
  }))
  .then("o convidado tem sessão iniciada")(async ({ application, response, cookie }) => {
    // result verification
    expect(response.status).toBe(200);
    expect(await sessionEmail(application, cookie)).toBe(guestIdentities.user.email);

    return { application };
  })
  .and("o acesso do convidado é «aprovado» e sem ser administrador")(async ({ application }) => {
    // state verification
    expect(await accessOf(application, guestIdentities.user.email)).toEqual({
      status: "approved",
      administrator: false,
    });
  })
  .scenario("Num estágio só de leitura, ninguém entra como convidado administrador")
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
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
    expect(await guestsAndSessions(application)).toBe(0);
  })
  .scenario("Num estágio só de leitura, ninguém entra com Google")
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
  .when("a Ana pede para entrar com Google")(async ({ application }) => {
    // The request the «Entrar com Google» button would send; the stage has no Google client.
    const response = await application.request("/api/auth/sign-in/social", "", "POST", {
      provider: "google",
      callbackURL: "/",
    });

    const cookie = response.headers
      .getSetCookie()
      .map((header) => header.split(";")[0]!)
      .join("; ");

    return { application, response, cookie };
  })
  .then("o pedido é recusado")(async ({ application, response, cookie }) => {
    // result verification: no redirect to Google, no session
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.headers.get("location")).toBeNull();

    return { application, cookie };
  })
  .and("ninguém tem sessão iniciada")(async ({ application, cookie }) => {
    // result and state verification
    expect(await sessionEmail(application, cookie)).toBeUndefined();
    expect(await guestsAndSessions(application)).toBe(0);
  })
  .scenario("Num estágio só de leitura, a aplicação recusa todas as escritas")
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
  .and("que o convidado só de leitura tem sessão iniciada")(async ({ application }) => {
    const { response, cookie } = await signInAsGuest(application, "user");

    expect(response.status).toBe(200);
    expect(await sessionEmail(application, cookie)).toBe(guestIdentities.user.email);

    return { application, cookie, before: await storedState(application) };
  })
  .when("o convidado pede cada escrita da aplicação, o assistente incluído")(
    async ({ application, cookie, before }) => {
      const writes = postServerFunctionNames().filter((name) => !signInFunctions.has(name));

      // Every write the pages make, the assistant's among them, is in the list the source gives.
      expect(writes).toEqual(
        expect.arrayContaining([
          "updateCompanyProfile",
          "changeAccess",
          "setLoteCategoria",
          "sendMessage",
          "confirmChanges",
          "comment",
          "cite",
        ]),
      );

      const answers = await Promise.all(
        writes.map(async (name) => {
          const response = await postServerFunction(application, name, {
            cookie,
            data: inputs.get(name),
          });

          return { name, status: response.status, body: await response.json().catch(() => null) };
        }),
      );

      return { application, before, answers };
    },
  )
  .then("cada pedido é recusado porque a instalação é só de leitura")(
    async ({ application, before, answers }) => {
      // result verification: each write gets the read-only refusal, so no handler ran past it
      expect(answers).toEqual(
        answers.map(({ name }) => ({
          name,
          status: 403,
          body: { error: "Esta instalação é só de leitura." },
        })),
      );

      return { application, before };
    },
  )
  .and("a empresa, os acessos, as categorias e o assistente ficam como estavam")(
    async ({ application, before }) => {
      // state verification
      expect(await storedState(application)).toEqual(before);
    },
  )
  // Creating a database, and starting the compiled Worker, take longer than a unit test's default.
  // The browser scenario is bound in apps/web/tests/acceptance/e2e/read-only-stage.steps.ts.
  .run({ timeout: 240_000, includeTags: ["@backend"] });

afterAll(async () => {
  await readOnlyStage?.close();
}, 60_000);
