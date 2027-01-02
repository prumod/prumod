import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor, ORIGIN } from "./support/actors.js";
import { database } from "./support/database.js";
import { showLotes } from "./support/groups.js";
import { concursoId, insertLote } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

const freguesias = new Map([
  ["Marrazes e Barosa", "União das freguesias de Marrazes e Barosa"],
  ["Todas", "Todas"],
]);

let missingConcursoId = randomUUID();

function consultaRegion(page: import("@playwright/test").Page, titulo: string) {
  return page.getByRole("region", { name: titulo });
}

Given(
  /^que o Prumod (?:tem|passa a ter) o lote (\d+) do concurso «([^»]+)» em ([^,]+), ([^,]+), (.+)$/,
  async ({}, lote, titulo, distrito, concelho, freguesia) => {
    await insertLote(titulo, {
      lote,
      distrito,
      concelho,
      freguesia: freguesias.get(freguesia) ?? freguesia,
    });
  },
);

Given(
  /^que o Prumod tem os lotes idênticos 2 e 3 e o lote distinto 1 do concurso «([^»]+)» em ([^,]+), ([^,]+), (.+)$/,
  async ({}, titulo, distrito, concelho, freguesia) => {
    const resolvedFreguesia = freguesias.get(freguesia) ?? freguesia;

    await insertLote(titulo, {
      lote: "1",
      distrito,
      concelho,
      freguesia: resolvedFreguesia,
      "valor anunciado": "100 000 €",
    });

    const id = await concursoId(titulo);

    for (const numero of [2, 3]) {
      await database().query(
        `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, distrito_code,
                           concelho_code, freguesia_code, local_anuncio, latitude, longitude,
                           point_approximate, valor_cents, prazo_execucao_dias, categoria_cpv)
         VALUES ($1, $2, $3, $4, 'freguesia', '100934', '10', '1009', '100934', '[]',
                 39.7767, -8.8071, false, 20000000, 180, '1')`,
        [randomUUID(), id, numero, `${titulo} — bloco comum`],
      );
    }
  },
);

Given(
  /^(?:a|o) (\p{L}+) abriu a descoberta com o concurso «([^»]+)» no endereço$/u,
  async ({ browser }, name, titulo) => {
    const { page } = await actorFor(browser, name);

    await page.goto(`${ORIGIN}/?consultaId=${await concursoId(titulo)}`);
  },
);

Given(/^a descoberta mostrou a recusa «([^»]+)»$/, async ({ browser }, message) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.getByRole("alert")).toHaveText(message, SHOW);
  await expect.poll(() => new URL(page.url()).searchParams.has("consultaId"), SHOW).toBe(false);
});

Given(/^que a distância da tabela é de (\d+) km$/, async ({ browser }, km) => {
  const { page } = await actorFor(browser, "Ana");

  await page.goto(`${ORIGIN}/?distanceKm=${km}`);
  await expect(page.getByRole("slider", { name: "Distância até" })).toHaveValue(String(km), SHOW);
});

Given(
  /^(?:que )?(?:a|o) (\p{L}+) tem o concurso «([^»]+)» em consulta$/u,
  async ({ browser }, name, titulo) => {
    const { page } = await actorFor(browser, name);

    await page.getByRole("button", { name: `Consultar o concurso «${titulo}»` }).click();
    await expect(consultaRegion(page, titulo)).toBeVisible(SHOW);
  },
);

Given(/^que o endereço da descoberta leva um concurso que não existe$/, async () => {
  missingConcursoId = randomUUID();
});

When(/^(?:a|o) (\p{L}+) abre a descoberta com esse endereço$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.goto(`${ORIGIN}/?consultaId=${missingConcursoId}`);
});

When(
  /^(?:a|o) (\p{L}+) abre a descoberta com o concurso «([^»]+)» no endereço$/u,
  async ({ browser }, name, titulo) => {
    const { page } = await actorFor(browser, name);

    await page.goto(`${ORIGIN}/?consultaId=${await concursoId(titulo)}`);
  },
);

When(
  /^(?:a|o) (\p{L}+) abre o concurso «([^»]+)» na tabela$/u,
  async ({ browser }, name, titulo) => {
    const { page } = await actorFor(browser, name);

    await page.getByRole("button", { name: `Consultar o concurso «${titulo}»` }).click();
  },
);

When(/^(?:a|o) (\p{L}+) volta à lista$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.getByRole("button", { name: "← Voltar à lista" }).click();
});

When(
  /^(?:a|o) (\p{L}+) altera a categoria do grupo de lotes 2 e 3 para «([^»]+)»$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);
    const row = page.getByRole("row").filter({ hasText: "Iguais nos dados do anúncio" });

    await row.getByRole("button", { name: "Alterar a categoria de Lotes 2 e 3" }).click();
    await expect(
      row.getByRole("list", { name: "Categorias do anexo I para Lotes 2 e 3" }),
    ).toBeVisible(SHOW);
    await row.getByRole("button", { name: label, exact: true }).click();
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o aviso «([^»]+)» mesmo depois de a consulta atualizar$/u,
  async ({ browser }, name, message) => {
    const { page } = await actorFor(browser, name);

    await expect(page.getByRole("alert")).toHaveText(message, SHOW);
    await expect(page.getByRole("button", { name: "Repor categoria do CPV" })).toHaveCount(0, SHOW);
    await expect(page.getByRole("alert")).toHaveText(message, SHOW);
  },
);

Then(/^a consulta não está aberta$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.getByRole("button", { name: "← Voltar à lista" })).toHaveCount(0, SHOW);
});

Then(
  /^a consulta agrupa os lotes 2 e 3 com «Iguais nos dados do anúncio»$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");
    const row = page.getByRole("row").filter({ hasText: "Iguais nos dados do anúncio" });

    await expect(row).toHaveCount(1, SHOW);
    await expect(row).toContainText("Lotes 2 e 3", SHOW);
  },
);

Then(
  /^o grupo de lotes 2 e 3 mostra a categoria «([^»]+)» com origem «([^»]+)»$/,
  async ({ browser }, label, origin) => {
    const { page } = await actorFor(browser, "Ana");
    const row = page.getByRole("row").filter({ hasText: "Iguais nos dados do anúncio" });

    await expect(row).toContainText(label.replace(/^\d+\.ª\s+/, ""), SHOW);
    await expect(row.getByText(origin, { exact: true })).toBeVisible(SHOW);

    if (origin === "manual")
      await expect(
        row.getByRole("button", { name: "Repor categoria do CPV de Lotes 2 e 3" }),
      ).toBeVisible(SHOW);
  },
);

Then(
  /^a tabela mostra os lotes 2 e 3 de «([^»]+)» com a categoria «([^»]+)»$/,
  async ({ browser }, titulo, label) => {
    const { page } = await actorFor(browser, "Ana");
    const categoryName = label.replace(/^\d+\.ª\s+/, "");

    await showLotes(page, titulo);

    for (const numero of [2, 3]) {
      const row = page.getByRole("row", { name: `Lote ${numero} de «${titulo}»`, exact: true });

      await expect(row).toContainText(categoryName, SHOW);
      await expect(row.getByText("manual", { exact: true })).toBeVisible(SHOW);
    }
  },
);

Then(/^a distância da tabela continua a ser de (\d+) km$/, async ({ browser }, km) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.getByRole("slider", { name: "Distância até" })).toHaveValue(String(km), SHOW);
});

Then(/^a consulta continua a mostrar o concurso «([^»]+)»$/, async ({ browser }, titulo) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(consultaRegion(page, titulo)).toBeVisible(SHOW);
});

const refusalStatus = new Map([
  ["O concurso já não existe", 404],
  ["O concurso está fora do raio de pesquisa de 50 km", 403],
  ["Um lote da comparação está fora do raio de pesquisa de 50 km", 403],
]);

Then(/^a descoberta mostra a recusa «([^»]+)»$/, async ({ browser }, message) => {
  const actor = await actorFor(browser, "Ana");

  await expect(actor.page.getByRole("alert")).toHaveText(message, SHOW);

  const status = refusalStatus.get(message);

  if (status === undefined)
    throw new Error(`No HTTP status is known for the refusal «${message}».`);

  const refused = actor.serverFnResponses.filter((response) => response.status >= 400);

  expect(refused.map((response) => response.status)).toEqual([status]);
});

Then(/^a descoberta já não mostra nenhuma recusa$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.getByRole("alert")).toHaveCount(0, SHOW);
});

Then(/^o endereço da descoberta deixa de levar um concurso$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect.poll(() => new URL(page.url()).searchParams.has("consultaId"), SHOW).toBe(false);
});
