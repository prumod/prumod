import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { request as playwrightRequest } from "@playwright/test";
import { sql } from "drizzle-orm";
import { afterAll, expect } from "vitest";
import { DiscoveryView, viewDtoOf } from "../../../src/shared/modules/discovery/discovery.js";
import { feature } from "../../../../../features/access/server-function-access.feature";
import { ownClientAddress } from "../../support/clientAddress.js";
import {
  getServerFunction,
  payloadOf,
  postServerFunction,
  serverFunctionId,
  signInAsGuest,
  type ServerFunctionPayload,
} from "../../support/serverFunctions.js";
import { createTestApplication } from "../../support/testSupport.js";
import { signInWithFakeGoogle } from "../../support/testAuth.js";
import type { TestApplication } from "../../support/testSupport.js";
import type { FakeGoogleIdentity } from "../../support/testAuth.js";

const bundlePath = fileURLToPath(new URL("../../../dist/server/server.js", import.meta.url));

const builtFunctionList = [
  ...readFileSync(bundlePath, "utf8").matchAll(/functionName: "(\w+)_createServerFn_handler/g),
].map((match) => match[1]!);

const builtFunctions = new Set(builtFunctionList);

type AccessLevel = "public" | "signedIn" | "approved" | "administrator";

type HttpMethod = "GET" | "POST";

type AccessMatrixEntry = {
  readonly name: string;
  readonly method: HttpMethod;
  readonly level: AccessLevel;
  readonly input: ServerFunctionPayload | undefined;
  readonly writes: boolean;
  readonly allowedStatuses: readonly number[];
};

const sampleUuid = "00000000-0000-4000-8000-000000000001";
const secondUuid = "00000000-0000-4000-8000-000000000002";
const sampleView = viewDtoOf(DiscoveryView.initial());

const matrix: readonly AccessMatrixEntry[] = [
  {
    name: "getSignInOptions",
    method: "GET",
    level: "public",
    input: undefined,
    writes: false,
    allowedStatuses: [200],
  },
  {
    name: "getAssistantProvider",
    method: "GET",
    level: "public",
    input: undefined,
    writes: false,
    allowedStatuses: [200],
  },
  {
    name: "signInAsGuest",
    method: "POST",
    level: "public",
    input: { role: "user" },
    writes: true,
    allowedStatuses: [404],
  },
  {
    name: "getMyAccess",
    method: "POST",
    level: "signedIn",
    input: undefined,
    writes: true,
    allowedStatuses: [200],
  },
  {
    name: "getCompanyProfile",
    method: "GET",
    level: "approved",
    input: undefined,
    writes: false,
    allowedStatuses: [200],
  },
  {
    name: "updateCompanyProfile",
    method: "POST",
    level: "approved",
    input: { name: "Prumod", morada: "Rua 1", radiusKm: 30, alvara: [] },
    writes: true,
    allowedStatuses: [200],
  },
  {
    name: "listLotesAsJson",
    method: "GET",
    level: "approved",
    input: {
      estado: [],
      entidadeIds: [],
      categorias: [],
      placeIds: [],
      sort: "recent",
      distanceKm: 30,
    },
    writes: false,
    allowedStatuses: [200],
  },
  {
    name: "getComparison",
    method: "GET",
    level: "approved",
    input: { loteIds: [sampleUuid, secondUuid] },
    writes: false,
    allowedStatuses: [404],
  },
  {
    name: "getConcurso",
    method: "GET",
    level: "approved",
    input: { concursoId: sampleUuid },
    writes: false,
    allowedStatuses: [404],
  },
  {
    name: "setLoteCategoria",
    method: "POST",
    level: "approved",
    input: { loteId: sampleUuid, categoria: null },
    writes: true,
    allowedStatuses: [404],
  },
  {
    name: "getContext",
    method: "GET",
    level: "approved",
    input: undefined,
    writes: false,
    allowedStatuses: [200],
  },
  {
    name: "editContextItem",
    method: "POST",
    level: "approved",
    input: { id: sampleUuid, text: "texto" },
    writes: true,
    allowedStatuses: [404],
  },
  {
    name: "deleteContextItem",
    method: "POST",
    level: "approved",
    input: { id: sampleUuid },
    writes: true,
    allowedStatuses: [404],
  },
  {
    name: "getConversationAsJson",
    method: "GET",
    level: "approved",
    input: undefined,
    writes: false,
    allowedStatuses: [200],
  },
  {
    name: "newConversation",
    method: "POST",
    level: "approved",
    input: undefined,
    writes: true,
    allowedStatuses: [200],
  },
  {
    name: "clearUnsentContext",
    method: "POST",
    level: "approved",
    input: undefined,
    writes: true,
    allowedStatuses: [200],
  },
  {
    name: "setAssistantMode",
    method: "POST",
    level: "approved",
    input: { mode: "confirm" },
    writes: true,
    allowedStatuses: [200],
  },
  {
    name: "sendMessage",
    method: "POST",
    level: "approved",
    input: { text: "Olá", itemIds: [], view: sampleView, position: 1 },
    writes: true,
    allowedStatuses: [200],
  },
  {
    name: "revert",
    method: "POST",
    level: "approved",
    input: { position: 1 },
    writes: true,
    allowedStatuses: [200],
  },
  {
    name: "cite",
    method: "POST",
    level: "approved",
    input: { concursoId: sampleUuid, field: "titulo", excerpt: "título" },
    writes: true,
    allowedStatuses: [404],
  },
  {
    name: "comment",
    method: "POST",
    level: "approved",
    input: { loteIds: [sampleUuid], text: "comentário" },
    writes: true,
    allowedStatuses: [404],
  },
  {
    name: "confirmChanges",
    method: "POST",
    level: "approved",
    input: {
      answers: [{ stepId: sampleUuid, confirmed: true }],
      view: sampleView,
      position: 1,
    },
    writes: true,
    allowedStatuses: [409],
  },
  {
    name: "listPeople",
    method: "GET",
    level: "administrator",
    input: undefined,
    writes: false,
    allowedStatuses: [200],
  },
  {
    name: "changeAccess",
    method: "POST",
    level: "administrator",
    input: { userId: "user-pending", action: "revoke" },
    writes: true,
    allowedStatuses: [200],
  },
];

const levelRank: Record<AccessLevel, number> = {
  public: 0,
  signedIn: 1,
  approved: 2,
  administrator: 3,
};

const actorRank = {
  anonymous: 0,
  pending: 1,
  revoked: 1,
  approved: 2,
  approvedOther: 2,
  administrator: 3,
} as const;

type ActorKind = keyof typeof actorRank;

type SignedInActorKind = Exclude<ActorKind, "anonymous">;

type Actor = { readonly kind: ActorKind; readonly cookie?: string };

const signedInKinds: readonly SignedInActorKind[] = [
  "pending",
  "revoked",
  "approved",
  "approvedOther",
  "administrator",
];

function assertInventory() {
  const declared = new Set(matrix.map((row) => row.name));
  const missingFromMatrix = [...builtFunctions].filter((name) => !declared.has(name)).sort();
  const missingFromBuild = [...declared].filter((name) => !builtFunctions.has(name)).sort();

  expect(builtFunctionList.length, "Duplicate server function names in built server").toBe(
    builtFunctions.size,
  );
  expect(missingFromMatrix, `Built server functions missing from access matrix`).toEqual([]);
  expect(missingFromBuild, `Access matrix rows missing from built server`).toEqual([]);
  expect(matrix).toHaveLength(builtFunctions.size);
}

async function snapshot(application: TestApplication) {
  const { rows } = await application.db.execute<{ table_name: string; digest: string | null }>(sql`
    SELECT
      table_name,
      md5(query_to_xml(format('SELECT * FROM %I.%I', table_schema, table_name), false, true, '')::text) AS digest
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name`);

  return rows;
}

const identities: Record<SignedInActorKind, FakeGoogleIdentity> = {
  pending: {
    sub: "google-pending",
    email: "pending@exemplo.test",
    emailVerified: true,
    name: "Pendente",
  },
  revoked: {
    sub: "google-revoked",
    email: "revoked@exemplo.test",
    emailVerified: true,
    name: "Revogada",
  },
  approved: {
    sub: "google-approved",
    email: "approved@exemplo.test",
    emailVerified: true,
    name: "Aprovada",
  },
  approvedOther: {
    sub: "google-approved-other",
    email: "approved-other@exemplo.test",
    emailVerified: true,
    name: "Outra Aprovada",
  },
  administrator: {
    sub: "google-administrator",
    email: "administrator@exemplo.test",
    emailVerified: true,
    name: "Administradora",
  },
};

const statuses: Record<SignedInActorKind, { status: string; administrator: boolean }> = {
  pending: { status: "pending", administrator: false },
  revoked: { status: "revoked", administrator: false },
  approved: { status: "approved", administrator: false },
  approvedOther: { status: "approved", administrator: false },
  administrator: { status: "approved", administrator: true },
};

let normalApplication: TestApplication | undefined;
let readOnlyApplication: TestApplication | undefined;
let actors: Record<ActorKind, Actor> | undefined;

async function preparedApplication() {
  normalApplication ??= await createTestApplication();
  await normalApplication.reset();

  await Promise.all(
    signedInKinds.map(async (kind) => {
      const identity = identities[kind];
      const access = statuses[kind];

      await normalApplication!.db.execute(
        sql`INSERT INTO "user" (id, name, email, "emailVerified") VALUES (${"user-" + kind}, ${identity.name}, ${identity.email}, true)`,
      );
      await normalApplication!.db.execute(
        sql`INSERT INTO user_access (user_id, administrator, approved, status, company_id) VALUES (${"user-" + kind}, ${access.administrator}, ${access.status === "approved"}, ${access.status}, (SELECT id FROM company LIMIT 1))`,
      );
    }),
  );

  const request = await playwrightRequest.newContext();

  const [pendingCookie, revokedCookie, approvedCookie, approvedOtherCookie, administratorCookie] =
    await Promise.all(
      signedInKinds.map((kind) =>
        signInWithFakeGoogle(request, normalApplication!.origin, identities[kind]),
      ),
    );

  await request.dispose();

  const toHeader = (cookie: readonly { readonly name: string; readonly value: string }[]) =>
    cookie.map(({ name, value }) => `${name}=${value}`).join("; ");

  actors = {
    anonymous: { kind: "anonymous" },
    pending: { kind: "pending", cookie: toHeader(pendingCookie!) },
    revoked: { kind: "revoked", cookie: toHeader(revokedCookie!) },
    approved: { kind: "approved", cookie: toHeader(approvedCookie!) },
    approvedOther: { kind: "approvedOther", cookie: toHeader(approvedOtherCookie!) },
    administrator: { kind: "administrator", cookie: toHeader(administratorCookie!) },
  };

  return normalApplication;
}

async function preparedReadOnlyApplication() {
  readOnlyApplication ??= await createTestApplication(0, undefined, "demo");
  await readOnlyApplication.reset();

  return readOnlyApplication;
}

function callRow(application: TestApplication, row: AccessMatrixEntry, actor: Actor) {
  return row.method === "GET"
    ? getServerFunction(application, row.name, { cookie: actor.cookie, data: row.input })
    : postServerFunction(application, row.name, {
        cookie: actor.cookie,
        data: row.input,
        clientAddress: ownClientAddress(),
      });
}

async function runMatrix(kind: ActorKind) {
  assertInventory();
  const app = await preparedApplication();
  const actor = actors![kind];

  for (const row of matrix) {
    const shouldRefuse = actorRank[kind] < levelRank[row.level];
    const before = shouldRefuse ? await snapshot(app) : undefined;
    const response = await callRow(app, row, actor);

    if (shouldRefuse) {
      expect(response.status, `${kind} ${row.name}`).toBe(kind === "anonymous" ? 401 : 403);
      expect(await snapshot(app), `${kind} ${row.name} mutated the database`).toEqual(before);
    } else {
      expect(
        row.allowedStatuses,
        `${kind} ${row.name} returned unexpected status ${response.status}`,
      ).toContain(response.status);
    }
  }
}

async function postWithForeignHeader(
  app: TestApplication,
  row: AccessMatrixEntry,
  cookie: string,
  header: "origin" | "referer",
) {
  const foreignOrigin = app.origin.replace("127.0.0.1", "localhost");

  const headers = new Headers({
    cookie,
    "x-tsr-serverFn": "true",
    ...ownClientAddress(),
  });

  if (header === "origin") headers.set("origin", foreignOrigin);
  else headers.set("referer", `${foreignOrigin}/`);

  if (row.input !== undefined) headers.set("content-type", "application/json");

  return fetch(foreignOrigin + "/_serverFn/" + serverFunctionId(row.name), {
    method: "POST",
    headers,
    body: row.input !== undefined ? payloadOf(row.input) : null,
  });
}

feature
  .scenario("Uma pessoa anónima é avaliada em todas as funções do servidor")
  .given("que a matriz está preparada")(() => ({}))
  .when("a pessoa anónima chama todas as funções")(() => ({}))
  .then("a matriz recusa ou permite cada função conforme declarado")(() => runMatrix("anonymous"))

  .scenario("Uma pessoa pendente é avaliada em todas as funções do servidor")
  .given("que a matriz está preparada")(() => ({}))
  .when("a pessoa pendente chama todas as funções")(() => ({}))
  .then("a matriz recusa ou permite cada função conforme declarado")(() => runMatrix("pending"))

  .scenario("Uma pessoa revogada é avaliada em todas as funções do servidor")
  .given("que a matriz está preparada")(() => ({}))
  .when("a pessoa revogada chama todas as funções")(() => ({}))
  .then("a matriz recusa ou permite cada função conforme declarado")(() => runMatrix("revoked"))

  .scenario("Uma pessoa aprovada sem administração é avaliada em todas as funções do servidor")
  .given("que a matriz está preparada")(() => ({}))
  .when("a pessoa aprovada sem administração chama todas as funções")(() => ({}))
  .then("a matriz recusa ou permite cada função conforme declarado")(() => runMatrix("approved"))

  .scenario("Uma pessoa administradora é avaliada em todas as funções do servidor")
  .given("que a matriz está preparada")(() => ({}))
  .when("a pessoa administradora chama todas as funções")(() => ({}))
  .then("a matriz recusa ou permite cada função conforme declarado")(() =>
    runMatrix("administrator"),
  )

  .scenario(
    "Uma pessoa não consegue usar identificadores privados de outra pessoa, mesmo como administradora",
  )
  .given("que a matriz está preparada")(async () => ({ app: await preparedApplication() }))
  .when("outra pessoa chama as funções com identificadores privados da pessoa A")(
    async ({ app }) => {
      const foreignItemId = "00000000-0000-4000-8000-0000000000aa";
      const foreignConversationId = "00000000-0000-4000-8000-0000000000ab";
      const foreignMessageId = "00000000-0000-4000-8000-0000000000ac";
      const foreignRunId = "00000000-0000-4000-8000-0000000000ad";
      const foreignStepId = "00000000-0000-4000-8000-0000000000ae";

      await app.db.execute(sql`
        INSERT INTO context_item (id, company_id, owner_user_id, kind, author, text)
        VALUES (${foreignItemId}, (SELECT id FROM company LIMIT 1), 'user-approved', 'comment', 'person', 'nota privada da pessoa A')`);

      await app.db.execute(sql`
        INSERT INTO conversation (id, company_id, owner_user_id)
        VALUES (${foreignConversationId}, (SELECT id FROM company LIMIT 1), 'user-approved')`);

      await app.db.execute(sql`
        INSERT INTO conversation_message (id, conversation_id, position, kind, text, view_at_send, turn_input)
        VALUES (${foreignMessageId}, ${foreignConversationId}, 1, 'request', 'alterar raio', ${JSON.stringify(sampleView)}::jsonb, 'alterar raio')`);

      await app.db.execute(sql`
        INSERT INTO assistant_run (id, message_id, position, model_messages, outcome, reply)
        VALUES (${foreignRunId}, ${foreignMessageId}, 1, '[]'::jsonb, 'awaitingConfirmation', 'Confirma a alteração?')`);

      await app.db.execute(sql`
        INSERT INTO assistant_step (id, run_id, position, action, kind, input, outcome, effect, confirmation)
        VALUES (${foreignStepId}, ${foreignRunId}, 1, 'updateCompanyProfile', 'data', '{"radiusKm":40}'::jsonb, 'awaitingConfirmation', 'Alterar o raio para 40 km', 'pending')`);

      return { app, foreignItemId, foreignStepId };
    },
  )
  .then("cada tentativa é recusada sem revelar se o identificador existe")(
    async ({ app, foreignItemId, foreignStepId }) => {
      const nonexistentId = "00000000-0000-4000-8000-000000000099";
      const callers = [actors!.approvedOther, actors!.administrator];

      for (const caller of callers) {
        const before = await snapshot(app);

        const editForeign = await postServerFunction(app, "editContextItem", {
          cookie: caller.cookie,
          data: { id: foreignItemId, text: "alterado por B" },
          clientAddress: ownClientAddress(),
        });

        const editMissing = await postServerFunction(app, "editContextItem", {
          cookie: caller.cookie,
          data: { id: nonexistentId, text: "alterado por B" },
          clientAddress: ownClientAddress(),
        });

        expect(editForeign.status, `${caller.kind} editContextItem`).toBe(editMissing.status);
        expect(editForeign.status).toBe(404);
        expect(await editForeign.text()).toBe(await editMissing.text());
        expect(await snapshot(app)).toEqual(before);

        const deleteForeign = await postServerFunction(app, "deleteContextItem", {
          cookie: caller.cookie,
          data: { id: foreignItemId },
          clientAddress: ownClientAddress(),
        });

        const deleteMissing = await postServerFunction(app, "deleteContextItem", {
          cookie: caller.cookie,
          data: { id: nonexistentId },
          clientAddress: ownClientAddress(),
        });

        expect(deleteForeign.status, `${caller.kind} deleteContextItem`).toBe(deleteMissing.status);
        expect(deleteForeign.status).toBe(404);
        expect(await deleteForeign.text()).toBe(await deleteMissing.text());
        expect(await snapshot(app)).toEqual(before);

        const sendForeign = await postServerFunction(app, "sendMessage", {
          cookie: caller.cookie,
          data: {
            text: "Olá",
            itemIds: [foreignItemId],
            view: sampleView,
            position: 1,
          },
          clientAddress: ownClientAddress(),
        });

        await postServerFunction(app, "newConversation", {
          cookie: caller.cookie,
          clientAddress: ownClientAddress(),
        });

        const sendMissing = await postServerFunction(app, "sendMessage", {
          cookie: caller.cookie,
          data: {
            text: "Olá",
            itemIds: [nonexistentId],
            view: sampleView,
            position: 1,
          },
          clientAddress: ownClientAddress(),
        });

        const normalize = (body: string) =>
          body
            .replaceAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<uuid>")
            .replaceAll(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g, "<timestamp>");

        expect(sendForeign.status, `${caller.kind} sendMessage`).toBe(sendMissing.status);
        expect(normalize(await sendForeign.text())).toBe(normalize(await sendMissing.text()));

        const beforeConfirm = await snapshot(app);

        const confirmForeign = await postServerFunction(app, "confirmChanges", {
          cookie: caller.cookie,
          data: {
            answers: [{ stepId: foreignStepId, confirmed: true }],
            view: sampleView,
            position: 2,
          },
          clientAddress: ownClientAddress(),
        });

        const confirmMissing = await postServerFunction(app, "confirmChanges", {
          cookie: caller.cookie,
          data: {
            answers: [{ stepId: nonexistentId, confirmed: true }],
            view: sampleView,
            position: 2,
          },
          clientAddress: ownClientAddress(),
        });

        expect(confirmForeign.status, `${caller.kind} confirmChanges`).toBe(confirmMissing.status);
        expect(confirmForeign.status).toBe(409);
        expect(await confirmForeign.text()).toBe(await confirmMissing.text());
        expect(await snapshot(app), `${caller.kind} confirmChanges mutated the database`).toEqual(
          beforeConfirm,
        );

        const ownContext = await getServerFunction(app, "getContext", { cookie: caller.cookie });

        expect(ownContext.status).toBe(200);
        expect(await ownContext.text()).not.toContain("nota privada da pessoa A");
      }

      const { rows } = await app.db.execute<{ text: string }>(
        sql`SELECT text FROM context_item WHERE id = ${foreignItemId}`,
      );

      expect(rows).toEqual([{ text: "nota privada da pessoa A" }]);

      const { rows: stepRows } = await app.db.execute<{ confirmation: string | null }>(
        sql`SELECT confirmation FROM assistant_step WHERE id = ${foreignStepId}`,
      );

      expect(stepRows).toEqual([{ confirmation: "pending" }]);
    },
  )

  .scenario("Uma origem estrangeira não escreve e as rotas públicas mantêm a superfície")
  .given("que a matriz está preparada")(async () => ({ app: await preparedApplication() }))
  .when("a origem estrangeira chama as escritas")(({ app }) => ({ app }))
  .then("as rotas respondem conforme o contrato")(async ({ app }) => {
    const cookie = actors!.administrator.cookie!;
    const writeRows = matrix.filter((item) => item.writes && item.name !== "signInAsGuest");

    for (const row of writeRows) {
      for (const header of ["origin", "referer"] as const) {
        const before = await snapshot(app);
        const response = await postWithForeignHeader(app, row, cookie, header);

        expect(response.status, `${row.name} (${header})`).toBe(403);
        expect(response.headers.get("content-type")).toContain("application/json");
        expect(await response.json()).toEqual({ error: expect.any(String) });
        expect(await snapshot(app), `${row.name} (${header}) mutated the database`).toEqual(before);
      }
    }

    expect((await app.request("/api/analytics-config")).status).toBe(200);
    expect((await app.request("/api/auth/get-session")).status).toBe(200);

    const updateUser = await fetch(`${app.origin}/api/auth/update-user`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json", ...ownClientAddress() },
      body: "{}",
    });

    expect(updateUser.status).toBe(404);
    expect((await app.request("/api/unknown", cookie)).status).toBe(404);
  })

  .scenario(
    "Num estágio só de leitura, a matriz recusa as escritas exceto a permissão explícita de demonstração",
  )
  .given("que o estágio só de leitura está preparado")(async () => {
    const app = await preparedReadOnlyApplication();
    const { response, cookie } = await signInAsGuest(app, "user");

    expect(response.status).toBe(200);

    return { app, cookie };
  })
  .when("o convidado chama todas as funções da matriz")(({ app, cookie }) => ({ app, cookie }))
  .then(
    "as leituras e o assistente de demonstração são permitidos e as restantes escritas são recusadas",
  )(async ({ app, cookie }) => {
    assertInventory();
    const guest: Actor = { kind: "approved", cookie };

    for (const row of matrix) {
      const before = await snapshot(app);
      const response = await callRow(app, row, guest);

      if (row.level === "administrator") {
        expect(response.status, `read-only ${row.name}`).toBe(403);
        expect(await snapshot(app), `read-only ${row.name} mutated the database`).toEqual(before);
      } else if (row.name === "getMyAccess") {
        expect(response.status, `read-only ${row.name}`).toBe(200);
        expect(await snapshot(app), `read-only ${row.name} mutated the database`).toEqual(before);
      } else if (row.name === "signInAsGuest" || row.name === "sendMessage") {
        expect(response.status, `read-only ${row.name}`).toBe(200);
      } else if (row.writes) {
        expect(response.status, `read-only ${row.name}`).toBe(403);
        expect(await response.json()).toEqual({ error: "Esta instalação é só de leitura." });
        expect(await snapshot(app), `read-only ${row.name} mutated the database`).toEqual(before);
      } else {
        expect(
          row.allowedStatuses,
          `read-only ${row.name} returned unexpected status ${response.status}`,
        ).toContain(response.status);
      }
    }

    const signInRow = matrix.find((item) => item.name === "signInAsGuest")!;
    const beforeForeignGuest = await snapshot(app);
    const foreignGuest = await postWithForeignHeader(app, signInRow, cookie, "origin");

    expect(foreignGuest.status, "read-only signInAsGuest foreign origin").toBe(403);
    expect(await snapshot(app)).toEqual(beforeForeignGuest);
  })
  .run({ timeout: 240_000, includeTags: ["@backend"] });

afterAll(async () => {
  await normalApplication?.close();
  await readOnlyApplication?.close();
}, 60_000);
