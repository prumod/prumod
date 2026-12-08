import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor, ORIGIN } from "./support/actors.js";
import { database } from "./support/database.js";
import { concursoId, insertLote } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

// Earth radius and the company's point in Leiria, as the listing measures them (discovery steps).
const EARTH_RADIUS_KM = 6371.0088;
const LEIRIA = { latitude: 39.7436, longitude: -8.8071 };

/** The freguesias the scenarios name in short; the places of the database use the CAOP name. */
const freguesiaNames = new Map([
  ["Marrazes e Barosa", "União das freguesias de Marrazes e Barosa"],
]);

/** «Leiria, Leiria, Marrazes e Barosa» as the row of a lote that insertLote reads. */
function placeRow(text: string, numero = "1") {
  const [distrito = "", concelho = "", freguesia = ""] = text.split(", ");

  return {
    lote: numero,
    distrito,
    concelho,
    freguesia: freguesiaNames.get(freguesia) ?? freguesia,
  };
}

function comparisonRegion(page: Page) {
  return page.getByRole("region", { name: "Comparação", exact: true });
}

function selectionBar(page: Page) {
  return page.getByRole("toolbar", { name: "Seleção de lotes" });
}

function loteRow(page: Page, numero: string, titulo: string) {
  return page.getByRole("row", { name: `Lote ${numero} de «${titulo}»`, exact: true });
}

async function clickLote(page: Page, numero: string, titulo: string, modifier?: "Control") {
  await loteRow(page, numero, titulo).click(
    modifier === undefined ? undefined : { modifiers: [modifier] },
  );
}

async function selectedCount(page: Page) {
  await expect(page.locator("tr[data-lote-id]").first()).toBeVisible(SHOW);

  return page.locator('tr[data-lote-id][aria-selected="true"]').count();
}

/** The database id of the lote numbered `numero` in the concurso named `titulo`. */
async function loteIdOf(titulo: string, numero: string) {
  const { rows } = await database().query(
    "SELECT l.id FROM lote l JOIN concurso c ON c.id = l.concurso_id WHERE c.titulo = $1 AND l.numero = $2",
    [titulo, Number(numero)],
  );

  // SAFETY: the query selects only the id column, which is a uuid, so the row's id is a string.
  return rows[0]!.id as string;
}

// Preconditions

Given(
  /^que o Prumod tem o concurso «([^»]+)» com o lote 1 em ([^,]+), ([^,]+), ([^,]+), e o concurso «([^»]+)» com o lote 1 em ([^,]+), ([^,]+), ([^,]+)$/,
  async (
    { $testInfo: _testInfo },
    titulo,
    distrito,
    concelho,
    freguesia,
    other,
    otherDistrito,
    otherConcelho,
    otherFreguesia,
  ) => {
    await insertLote(titulo, {
      concurso: titulo,
      ...placeRow(`${distrito}, ${concelho}, ${freguesia}`),
    });
    await insertLote(other, {
      concurso: other,
      ...placeRow(`${otherDistrito}, ${otherConcelho}, ${otherFreguesia}`),
    });
  },
);

Given(
  /^que o Prumod tem o lote 1 de «([^»]+)» em Leiria, Leiria, Marrazes e Barosa, e o lote 1 de «([^»]+)», a (\d+) km$/,
  async ({ $testInfo: _testInfo }, titulo, other, km) => {
    await insertLote(titulo, {
      concurso: titulo,
      ...placeRow("Leiria, Leiria, Marrazes e Barosa"),
    });
    await insertLote(other, { concurso: other, ...placeRow("Leiria, Leiria, Marrazes e Barosa") });

    // A point due north of the company, as far as the scenario names it.
    const degrees = ((Number(km) / EARTH_RADIUS_KM) * 180) / Math.PI;

    await database().query("UPDATE lote SET latitude = $2, longitude = $3 WHERE concurso_id = $1", [
      await concursoId(other),
      LEIRIA.latitude + degrees,
      LEIRIA.longitude,
    ]);
  },
);

Given(/^(?:a|o) (\p{L}+) abriu o concurso «([^»]+)»$/u, async ({ browser }, name, titulo) => {
  const { page } = await actorFor(browser, name);

  await loteRow(page, "1", titulo).dblclick();
  await expect(page.getByRole("region", { name: titulo })).toBeVisible(SHOW);
});

Given(
  /^(?:a|o) (\p{L}+) selecionou o lote (\d+) de «([^»]+)» e fez Ctrl\+clique no lote (\d+) de «([^»]+)»$/u,
  async ({ browser }, name, numero, titulo, otherNumero, otherTitulo) => {
    const { page } = await actorFor(browser, name);

    await clickLote(page, numero, titulo);
    await clickLote(page, otherNumero, otherTitulo, "Control");
  },
);

Given(
  /^a comparação do lote (\d+) de «([^»]+)» e do lote (\d+) de «([^»]+)» está aberta$/,
  async ({ browser }, numero, titulo, otherNumero, otherTitulo) => {
    const { page } = await actorFor(browser, "Ana");

    await clickLote(page, numero, titulo);
    await clickLote(page, otherNumero, otherTitulo, "Control");
    await selectionBar(page).getByRole("button", { name: "Comparar", exact: true }).click();
    await expect(comparisonRegion(page)).toBeVisible(SHOW);
  },
);

Given(/^que a vista atual filtra por distância até (\d+) km$/, async ({ browser }, km) => {
  const { page } = await actorFor(browser, "Ana");

  await page.getByRole("slider", { name: /Distância até/ }).fill(String(km));
  await expect(page.getByRole("slider", { name: /Distância até/ })).toHaveValue(String(km), SHOW);
});

// Actions

When(
  /^(?:a|o) (\p{L}+) (?:seleciona|selecionou) os (\d+) lotes com Ctrl\+A$/u,
  async ({ browser }, name, count) => {
    const { page } = await actorFor(browser, name);

    await page.keyboard.press("Control+a");
    await expect.poll(() => selectedCount(page), SHOW).toBe(Number(count));
  },
);

When(
  /^(?:a|o) (\p{L}+) seleciona os primeiros (\d+) lotes da tabela e clica em «([^»]+)» na barra de seleção$/u,
  async ({ browser }, name, count, label) => {
    const { page } = await actorFor(browser, name);
    const rows = page.locator("tr[data-lote-id]");

    for (let index = 0; index < Number(count); index += 1)
      await rows.nth(index).click(index === 0 ? undefined : { modifiers: ["Control"] });

    await selectionBar(page).getByRole("button", { name: label, exact: true }).click();
  },
);

When(
  /^(?:a|o) (\p{L}+) abre a descoberta com a comparação do lote (\d+) de «([^»]+)» e do lote (\d+) de «([^»]+)» no endereço$/u,
  async ({ browser }, name, numero, titulo, otherNumero, otherTitulo) => {
    const { page } = await actorFor(browser, name);
    const ids = [await loteIdOf(titulo, numero), await loteIdOf(otherTitulo, otherNumero)];

    await page.goto(`${ORIGIN}/?comparisonLoteIds=${encodeURIComponent(JSON.stringify(ids))}`);
  },
);

// Observations

Then(/^a comparação mostra os (\d+) lotes$/, async ({ browser }, count) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(
    comparisonRegion(page).getByRole("heading", { name: `Comparação de ${count} lotes` }),
  ).toBeVisible(SHOW);
});

Then(/^a comparação não abre$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(comparisonRegion(page)).toHaveCount(0, SHOW);
});

Then(/^a comparação fecha-se$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(comparisonRegion(page)).toHaveCount(0, SHOW);
});

Then(/^«Comparar» está desativado na barra de seleção$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(
    selectionBar(page).getByRole("button", { name: "Comparar", exact: true }),
  ).toBeDisabled(SHOW);
});

Then(/^(?:a|o) (\p{L}+) vê o aviso «([^»]+)»$/u, async ({ browser }, name, message) => {
  const { page } = await actorFor(browser, name);

  await expect(page.getByRole("alert")).toHaveText(message, SHOW);
});

Then(/^(?:a|o) (\p{L}+) já não vê o aviso «([^»]+)»$/u, async ({ browser }, name, message) => {
  const { page } = await actorFor(browser, name);

  await expect(page.getByRole("alert").filter({ hasText: message })).toHaveCount(0, SHOW);
});

Then(/^os (\d+) lotes continuam selecionados$/, async ({ browser }, count) => {
  const { page } = await actorFor(browser, "Ana");

  await expect.poll(() => selectedCount(page), SHOW).toBe(Number(count));
});

Then(/^a consulta do concurso «([^»]+)» está fechada$/, async ({ browser }, titulo) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.getByRole("region", { name: titulo })).toHaveCount(0, SHOW);
});

Then(/^a tabela lista só o concurso «([^»]+)»$/, async ({ browser }, titulo) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.locator("tbody[aria-label]")).toHaveCount(1, SHOW);
  await expect(page.locator(`tbody[aria-label="${titulo}"]`)).toBeVisible(SHOW);
});

Then(/^o endereço da descoberta deixa de levar a comparação$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect
    .poll(() => new URL(page.url()).searchParams.has("comparisonLoteIds"), SHOW)
    .toBe(false);
});
