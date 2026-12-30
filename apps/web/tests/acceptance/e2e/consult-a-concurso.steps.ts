import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { ORIGIN } from "./support/browsers.js";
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

Then(/^a consulta não está aberta$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.getByRole("button", { name: "Fechar consulta" })).toHaveCount(0, SHOW);
});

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
