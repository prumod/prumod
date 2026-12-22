import { expandAllGroups, showLotes } from "./support/groups.js";
import { randomUUID } from "node:crypto";
import { categorias } from "@prumod/shared/categorias";
import { expect, type Browser } from "@playwright/test";
import { createBdd, type DataTable } from "playwright-bdd";
import { centsOf } from "../../support/tables.js";
import { addSessionCookies, signInWithFakeGoogle } from "../../support/testAuth.js";
import { database } from "./support/database.js";
import { actorFor, ORIGIN } from "./support/actors.js";
import { lastRefusalStatus, recordRefusalStatus, resetRefusalStatus } from "./support/refusal.js";
import { serverFunctionId } from "../../support/serverFunctions.js";
import { ownClientAddress } from "../../support/clientAddress.js";

const SHOW = { timeout: 30_000 };

const { Before, After, Given, When, Then } = createBdd();

// Where each place that the scenarios name is: CAOP2025 codes and the representative point
// (packages/shared/src/places). The browser steps seed the database with SQL, so they spell out
// the few places they use instead of importing the catalogue.
type Place = {
  placeKind: string;
  placeId: string | null;
  distritoCode: string | null;
  concelhoCode: string | null;
  freguesiaCode: string | null;
  latitude: number | null;
  longitude: number | null;
};

const places = new Map<string, Place>([
  [
    "Leiria|Leiria|União das freguesias de Marrazes e Barosa",
    {
      placeKind: "freguesia",
      placeId: "100934",
      distritoCode: "10",
      concelhoCode: "1009",
      freguesiaCode: "100934",
      latitude: 39.7579,
      longitude: -8.84829,
    },
  ],
  [
    "Leiria|Pombal|Todas",
    {
      placeKind: "todoConcelho",
      placeId: "1015:todo",
      distritoCode: "10",
      concelhoCode: "1015",
      freguesiaCode: null,
      latitude: 39.9076,
      longitude: -8.63581,
    },
  ],
  [
    "Leiria|Leiria|Todas",
    {
      placeKind: "todoConcelho",
      placeId: "1009:todo",
      distritoCode: "10",
      concelhoCode: "1009",
      freguesiaCode: null,
      latitude: 39.76205,
      longitude: -8.77453,
    },
  ],
  [
    "Coimbra|Soure|Todas",
    {
      placeKind: "todoConcelho",
      placeId: "0615:todo",
      distritoCode: "06",
      concelhoCode: "0615",
      freguesiaCode: null,
      latitude: 40.07305,
      longitude: -8.64507,
    },
  ],
  [
    "Coimbra|Coimbra|Todas",
    {
      placeKind: "todoConcelho",
      placeId: "0603:todo",
      distritoCode: "06",
      concelhoCode: "0603",
      freguesiaCode: null,
      latitude: 40.21141,
      longitude: -8.43631,
    },
  ],
  [
    "Faro|Faro|Todas",
    {
      placeKind: "todoConcelho",
      placeId: "0805:todo",
      distritoCode: "08",
      concelhoCode: "0805",
      freguesiaCode: null,
      latitude: 37.03593,
      longitude: -7.93594,
    },
  ],
  [
    "Coimbra|Todos|Todas",
    {
      placeKind: "todoDistrito",
      placeId: "06:todo",
      distritoCode: "06",
      concelhoCode: null,
      freguesiaCode: null,
      latitude: null,
      longitude: null,
    },
  ],
  [
    "Todos|Todos|Todas",
    {
      placeKind: "todoPais",
      placeId: "pais:todo",
      distritoCode: null,
      concelhoCode: null,
      freguesiaCode: null,
      latitude: null,
      longitude: null,
    },
  ],
  [
    "Coimbra|Figueira da Foz|Marinha das Ondas",
    {
      placeKind: "freguesia",
      placeId: "060508",
      distritoCode: "06",
      concelhoCode: "0605",
      freguesiaCode: "060508",
      latitude: 40.04178,
      longitude: -8.85166,
    },
  ],
]);

// The request the discovery page makes for the listing, learned once from an approved person.
let listLotesRequest: { url: string; headers: Record<string, string> } | undefined;

Before(async () => {
  resetRefusalStatus();
  await database().query(
    "DELETE FROM context_item; DELETE FROM lote_categoria_manual; DELETE FROM lote; DELETE FROM anuncio; DELETE FROM concurso; DELETE FROM entidade_adjudicante",
  );
});

After(async () => {
  await database().query(
    "DELETE FROM context_item; DELETE FROM lote_categoria_manual; DELETE FROM lote; DELETE FROM anuncio; DELETE FROM concurso; DELETE FROM entidade_adjudicante",
  );
});

function categoriaCpvOf(label: string): string | null {
  if (label === "Por classificar") return null;

  const found = categorias.find(
    (categoria) => categoria.name === label || `${categoria.id}.ª ${categoria.name}` === label,
  );

  if (found === undefined) throw new Error("The browser steps do not know the categoria " + label);

  return found.id;
}

async function entidadeId(designacao = "Município de teste") {
  const existing = await database().query<{ id: string }>(
    "SELECT id FROM entidade_adjudicante WHERE designacao = $1 LIMIT 1",
    [designacao],
  );

  if (existing.rows[0]) return existing.rows[0].id;

  const id = randomUUID();

  await database().query(
    `INSERT INTO entidade_adjudicante (id, nipc_flag, designacao, designacao_normalizada)
     VALUES ($1, true, $2, $3)`,
    [id, designacao, designacao.toLowerCase()],
  );

  return id;
}

export async function concursoId(titulo: string, entidade = "Município de teste") {
  const existing = await database().query<{ id: string }>(
    "SELECT id FROM concurso WHERE titulo = $1",
    [titulo],
  );

  if (existing.rows[0]) return existing.rows[0].id;

  const id = randomUUID();

  await database().query(
    `INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, deadline, alterado,
                           intencao_cancelamento, lotes_alterados)
     VALUES ($1, $2, $3, '', '2026-12-02', now() + interval '30 days', false, false, false)`,
    [id, await entidadeId(entidade), titulo],
  );

  return id;
}

export async function insertLote(concurso: string, row: Readonly<Record<string, string>>) {
  const key = [row["distrito"], row["concelho"], row["freguesia"]].join("|");
  const place = places.get(key);

  if (!place) throw new Error("The browser steps do not know the place " + key);

  const valorCents =
    row["valor anunciado"] === undefined ? 22_000_000 : centsOf(row["valor anunciado"]);

  const categoriaCpv =
    row["categoria do CPV"] === undefined ? "1" : categoriaCpvOf(row["categoria do CPV"]);

  await database().query(
    `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, distrito_code,
                       concelho_code, freguesia_code, local_anuncio, latitude, longitude,
                       point_approximate, valor_cents, categoria_cpv)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '[]', $10, $11, false, $12, $13)`,
    [
      randomUUID(),
      await concursoId(concurso, row["entidade adjudicante"]),
      Number(row["lote"]),
      concurso + " (lote " + row["lote"] + ")",
      place.placeKind,
      place.placeId,
      place.distritoCode,
      place.concelhoCode,
      place.freguesiaCode,
      place.latitude,
      place.longitude,
      valorCents,
      categoriaCpv,
    ],
  );
}

// Preconditions

Given(
  /^que a empresa «Prumod de teste» fica em Leiria e tem o raio de pesquisa de 50 km$/,
  async () => {
    const { rows } = await database().query(
      "SELECT 1 FROM company WHERE name = 'Prumod de teste' AND location_label = 'Leiria' AND radius_km = 50",
    );

    expect(rows).toHaveLength(1);
  },
);

Given(/^que a empresa tem o alvará:$/, async ({}, table: DataTable) => {
  for (const row of table.hashes())
    await database().query(
      "INSERT INTO company_alvara (company_id, subcategoria, classe) VALUES ((SELECT id FROM company LIMIT 1), $1, $2)",
      [row["subcategoria"], Number(row["classe"])],
    );
});

Given(/^que o Prumod tem os lotes:$/, async ({}, table: DataTable) => {
  for (const row of table.hashes()) await insertLote(row["concurso"]!, row);
});

Given(
  /^que o concurso «([^»]+)» tem o prazo de entrega não indicado e sem intenção de cancelamento$/,
  async ({}, titulo) => {
    await database().query("UPDATE concurso SET deadline = NULL WHERE titulo = $1", [titulo]);
  },
);

// Actions

When(/^(?:a|o) (\p{L}+) abre a descoberta$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.goto("/");
});

// An approved person opens the page once, and the request it makes for the listing is kept.
async function learnListLotesRequest(
  browser: Browser,
  request: Parameters<typeof signInWithFakeGoogle>[0],
) {
  const identity = {
    sub: "google-learner",
    email: "learner@exemplo.test",
    emailVerified: true,
    name: "Learner",
  };

  await database().query(
    'INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true)',
    ["user-learner", identity.name, identity.email],
  );
  await database().query(
    `INSERT INTO account (id, "accountId", "providerId", "userId") VALUES ('account-learner', $1, 'google', 'user-learner')`,
    [identity.sub],
  );
  await database().query(
    `INSERT INTO user_access (user_id, administrator, approved, status, company_id)
     VALUES ('user-learner', false, true, 'approved', (SELECT id FROM company LIMIT 1))`,
  );

  const cookies = await signInWithFakeGoogle(request, ORIGIN, identity);

  const context = await browser.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: ownClientAddress(),
  });

  try {
    await addSessionCookies(context, ORIGIN, cookies);
    const page = await context.newPage();

    // The page asks for other things first (its sign-in options), so the request is picked by
    // the compiled id of listLotes.
    const listLotesPath = "/_serverFn/" + serverFunctionId("listLotes");

    const requested = page.waitForRequest(
      (each) => each.method() === "GET" && new URL(each.url()).pathname === listLotesPath,
      SHOW,
    );

    await page.goto("/");

    const found = await requested;
    const { cookie: _cookie, ...headers } = await found.allHeaders();

    return { url: found.url(), headers };
  } finally {
    await context.close();
  }
}

When(
  /^(?:a|o) (\p{L}+) pede a lista de lotes ao servidor$/u,
  async ({ browser, request }, name) => {
    const actor = await actorFor(browser, name);

    listLotesRequest ??= await learnListLotesRequest(browser, request);

    const response = await actor.context.request.get(listLotesRequest.url, {
      headers: listLotesRequest.headers,
      maxRedirects: 0,
    });

    recordRefusalStatus(response.status());
    await response.dispose();
  },
);

Given(/^a Ana expandiu todos os grupos$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expandAllGroups(page);
});

When(/^a Ana expande o grupo «([^»]+)»$/, async ({ browser }, titulo) => {
  const { page } = await actorFor(browser, "Ana");

  await page.getByRole("button", { name: `Expandir o grupo «${titulo}»`, exact: true }).click();
  await expect(page.getByRole("button", { name: `Recolher o grupo «${titulo}»` })).toHaveAttribute(
    "aria-expanded",
    "true",
    SHOW,
  );
});

Then(
  /^a tabela mostra apenas os concursos «([^»]+)» e «([^»]+)» recolhidos$/,
  async ({ browser }, first, second) => {
    const { page } = await actorFor(browser, "Ana");

    await expect(page.locator("tbody[aria-label] tr")).toHaveCount(2, SHOW);

    for (const titulo of [first, second])
      await expect(
        page.getByRole("button", { name: `Expandir o grupo «${titulo}»` }),
      ).toHaveAttribute("aria-expanded", "false", SHOW);
  },
);

// Observations

Then(/^o resumo do concurso «([^»]+)» mostra:$/, async ({ browser }, titulo, table: DataTable) => {
  const { page } = await actorFor(browser, "Ana");
  const group = page.getByRole("rowgroup", { name: titulo, exact: true });

  await expect(group.getByRole("button", { name: /^Expandir o grupo/ })).toBeVisible(SHOW);

  for (const row of table.hashes()) {
    const field = group
      .locator("dl div")
      .filter({ has: page.getByText(row["campo"]!, { exact: true }) });

    await expect(field.locator("dd")).toHaveText(row["valor"]!, SHOW);
  }
});

Then(
  /^(?:a|o) (\p{L}+) vê no cabeçalho da descoberta:$/u,
  async ({ browser }, name, table: DataTable) => {
    const { page } = await actorFor(browser, name);
    const profile = page.getByRole("term").first().locator("xpath=ancestor::dl");

    const labels = new Map([
      ["nome", "Nome"],
      ["localização", "Localização"],
      ["raio", "Raio"],
      ["alvará", "Alvará"],
    ]);

    for (const [field, value] of table.raw()) {
      const label = labels.get(field!);

      if (!label) throw new Error("Unknown header field " + field);

      await expect(
        profile.locator(`xpath=.//dt[normalize-space()="${label}"]/following-sibling::dd`),
      ).toHaveText(value!, SHOW);
    }
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o concurso «([^»]+)» com os lotes (\d+) e (\d+)$/u,
  async ({ browser }, name, titulo, first, second) => {
    const { page } = await actorFor(browser, name);

    await showLotes(page, titulo);
    await expect(
      page.locator(`tbody[aria-label="${titulo}"]`).locator("tr[data-lote-id] td:first-child"),
    ).toHaveText([String(first), String(second)], SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o concurso «([^»]+)» com o lote (\d+)$/u,
  async ({ browser }, name, titulo, numero) => {
    const { page } = await actorFor(browser, name);

    await showLotes(page, titulo);
    await expect(
      page.locator(`tbody[aria-label="${titulo}"]`).locator("tr[data-lote-id] td:first-child"),
    ).toHaveText([String(numero)], SHOW);
  },
);

Then(/^(?:a|o) (\p{L}+) não vê o concurso «([^»]+)»$/u, async ({ browser }, name, titulo) => {
  const { page } = await actorFor(browser, name);

  // The table has loaded: a listed concurso is there. Only then can a missing one mean anything.
  await expect(page.locator("tbody[aria-label]").first()).toBeVisible(SHOW);
  await expect(page.locator(`tbody[aria-label="${titulo}"]`)).toHaveCount(0);
});

Then(/^(?:a|o) (\p{L}+) vê a contagem «([^»]+)»$/u, async ({ browser }, name, count) => {
  const { page } = await actorFor(browser, name);

  await expect(page.getByRole("status").filter({ hasText: count })).toHaveText(count, SHOW);
});

Then(/^o servidor recusa o pedido com o código (\d+)$/, async ({}, code) => {
  expect(lastRefusalStatus()).toBe(Number(code));
});
