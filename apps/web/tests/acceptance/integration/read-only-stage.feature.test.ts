import { createHmac, randomUUID } from "node:crypto";
import { guestIdentities } from "@prumod/auth";
import { categorias } from "@prumod/shared/categorias";
import { sql } from "drizzle-orm";
import { afterAll, expect } from "vitest";
import { feature } from "../../../../../features/access/read-only-stage.feature";
import {
  accessOf,
  getServerFunction,
  guestsAndSessions,
  postServerFunction,
  postServerFunctionNames,
  sessionEmail,
  signInAsGuest,
} from "../../support/serverFunctions.js";
import { storedState } from "../../support/readOnlyState.js";
import { testAuthSettings } from "../../support/testAuth.js";
import { createTestApplication } from "../../support/testSupport.js";
import type { TestApplication } from "../../support/testSupport.js";

let readOnlyStage: TestApplication | undefined;

async function readOnlyApplication() {
  readOnlyStage ??= await createTestApplication(0, undefined, "demo");
  await readOnlyStage.reset();

  return readOnlyStage;
}

const signInFunctions = new Set(["signInAsGuest", "getMyAccess"]);

const inputs = new Map<string, Readonly<Record<string, string>>>([
  ["changeAccess", { userId: "user-ana", action: "revoke" }],
  ["setLoteCategoria", { loteId: randomUUID(), categoria: categorias[0]!.id }],
]);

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
    expect(response.status).toBe(200);
    expect(await sessionEmail(application, cookie)).toBe(guestIdentities.user.email);

    return { application };
  })
  .and("o acesso do convidado é «aprovado» e sem ser administrador")(async ({ application }) => {
    expect(await accessOf(application, guestIdentities.user.email)).toEqual({
      status: "approved",
      administrator: false,
    });

    return { application };
  })
  .and("a sessão do convidado não guarda o endereço IP nem o navegador")(
    async ({ application }) => {
      const { rows } = await application.db.execute(
        sql`SELECT "ipAddress", "userAgent" FROM session`,
      );

      expect(rows).toEqual([{ ipAddress: null, userAgent: null }]);
    },
  )
  .scenario(
    "Num estágio só de leitura, convidados que entram ao mesmo tempo pela primeira vez entram todos",
  )
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
  .when("vários convidados entram ao mesmo tempo pela primeira vez")(async ({ application }) => ({
    application,
    signIns: await Promise.all(Array.from({ length: 6 }, () => signInAsGuest(application, "user"))),
  }))
  .then("cada convidado tem sessão iniciada")(async ({ application, signIns }) => {
    expect(signIns.map(({ response }) => response.status)).toEqual(signIns.map(() => 200));
    expect(
      await Promise.all(signIns.map(({ cookie }) => sessionEmail(application, cookie))),
    ).toEqual(signIns.map(() => guestIdentities.user.email));

    return { application };
  })
  .and("existe um só convidado só de leitura")(async ({ application }) => {
    const { rows } = await application.db.execute(
      sql`SELECT email FROM "user" WHERE email LIKE '%@prumod.invalid'`,
    );

    expect(rows).toEqual([{ email: guestIdentities.user.email }]);
  })
  .scenario("Num estágio só de leitura, uma sessão que não é do convidado conta como sem sessão")
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
  .and("que a Ana, administradora, tem uma sessão de antes de o estágio ser só de leitura")(
    async ({ application }) => {
      const { cookie } = await signInAsGuest(application, "user");

      await application.db.execute(sql`
        INSERT INTO "user" (id, name, email, "emailVerified")
        VALUES ('user-ana', 'Ana', 'ana@exemplo.test', true)`);
      await application.db.execute(sql`
        INSERT INTO user_access (user_id, administrator, approved, status, company_id)
        VALUES ('user-ana', true, true, 'approved', (SELECT id FROM company LIMIT 1))`);
      await application.db.execute(sql`UPDATE session SET "userId" = 'user-ana'`);

      return { application, cookie };
    },
  )
  .when("a Ana abre a aplicação com essa sessão")(async ({ application, cookie }) => ({
    application,
    email: await sessionEmail(application, cookie),
    myAccess: await postServerFunction(application, "getMyAccess", { cookie }),
    people: await getServerFunction(application, "listPeople", { cookie }),
  }))
  .then("a Ana não tem sessão iniciada")(({ email, myAccess, people }) => {
    expect(email).toBeUndefined();

    return { myAccess, people };
  })
  .and("os pedidos do seu acesso e da lista de pessoas são recusados por falta de sessão")(
    ({ myAccess, people }) => {
      expect([myAccess.status, people.status]).toEqual([401, 401]);
    },
  )
  .scenario("Num estágio só de leitura, ver o próprio acesso não cria nenhum acesso")
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
  .and("que o convidado só de leitura tem sessão iniciada")(async ({ application }) => {
    const { response, cookie } = await signInAsGuest(application, "user");

    expect(response.status).toBe(200);

    return { application, cookie };
  })
  .and("que o acesso do convidado desapareceu")(async ({ application, cookie }) => {
    await application.db.execute(sql`DELETE FROM user_access`);

    return { application, cookie };
  })
  .when("o convidado pede o seu acesso")(async ({ application, cookie }) => ({
    application,
    response: await postServerFunction(application, "getMyAccess", { cookie }),
  }))
  .then("o convidado aparece «pendente»")(async ({ application, response }) => {
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('"pending"');

    return { application };
  })
  .and("nenhum acesso é criado")(async ({ application }) => {
    const { rows } = await application.db.execute(sql`SELECT user_id FROM user_access`);

    expect(rows).toEqual([]);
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
    expect(response.status).toBe(404);

    return { application, cookie };
  })
  .and("ninguém tem sessão iniciada")(async ({ application, cookie }) => {
    expect(await sessionEmail(application, cookie)).toBeUndefined();
    expect(await guestsAndSessions(application)).toBe(0);
  })
  .scenario("Num estágio só de leitura, ninguém entra com Google")
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
  .when("a Ana pede para entrar com Google")(async ({ application }) => {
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
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.headers.get("location")).toBeNull();

    return { application, cookie };
  })
  .and("ninguém tem sessão iniciada")(async ({ application, cookie }) => {
    expect(await sessionEmail(application, cookie)).toBeUndefined();
    expect(await guestsAndSessions(application)).toBe(0);
  })
  .scenario("Num estágio só de leitura, o regresso do Google é recusado sem mexer em nada")
  .given("que a aplicação corre num estágio só de leitura")(async () => ({
    application: await readOnlyApplication(),
  }))
  .and("que a Ana tem uma entrada com Google por concluir")(async ({ application }) => {
    const state = "pending-google-state";

    await application.db.execute(sql`
      INSERT INTO verification (id, identifier, value, "expiresAt")
      VALUES ('pending-google', ${"auth-state:" + state}, ${JSON.stringify({
        callbackURL: "/",
        codeVerifier: "verifier",
        expiresAt: Date.now() + 600_000,
      })}, now() + interval '10 minutes')`);

    const signature = createHmac("sha256", testAuthSettings.betterAuthSecret)
      .update(state)
      .digest("base64");

    return {
      application,
      state,
      cookie: "better-auth.state=" + encodeURIComponent(state + "." + signature),
    };
  })
  .when("o Google devolve a Ana à aplicação")(async ({ application, state, cookie }) => ({
    application,
    response: await application.request(
      "/api/auth/callback/google?code=google-code&state=" + state,
      cookie,
    ),
  }))
  .then("o pedido é recusado como inexistente")(({ application, response }) => {
    expect(response.status).toBe(404);

    return { application };
  })
  .and("a entrada com Google por concluir fica como estava")(async ({ application }) => {
    const { rows } = await application.db.execute(sql`SELECT id FROM verification`);

    expect(rows).toEqual([{ id: "pending-google" }]);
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
      expect(await storedState(application)).toEqual(before);
    },
  )
  .run({ timeout: 240_000, includeTags: ["@backend"] });

afterAll(async () => {
  await readOnlyStage?.close();
}, 60_000);
