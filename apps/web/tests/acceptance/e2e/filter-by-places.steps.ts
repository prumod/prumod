import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { concelhoRow, openPlaces, tickPlace } from "./support/places.js";

const SHOW = { timeout: 30_000 };

const { When, Then } = createBdd();

// Actions

When(/^(?:a|o) (\p{L}+) abre o filtro de locais$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await openPlaces(page);
});

When(
  /^(?:a|o) (\p{L}+) marca (?:o |a )?(.+) na árvore de locais$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);

    await tickPlace(page, label);
  },
);

When(/^(?:a|o) (\p{L}+) filtra a tabela por estes locais$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.getByRole("button", { name: "Filtrar por estes locais", exact: true }).click();
});

When(/^(?:a|o) (\p{L}+) retira o filtro de locais$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.getByRole("button", { name: "Retirar o filtro de locais", exact: true }).click();
});

// Observations

Then(
  /^(?:a|o) (\p{L}+) vê a árvore de locais começar por «([^»]+)»$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);

    await expect(
      page.getByRole("region", { name: "Escolher locais" }).getByRole("checkbox").first(),
    ).toHaveAccessibleName(label, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê «([^»]+)» no concelho de (.+)$/u,
  async ({ browser }, name, text, concelho) => {
    const { page } = await actorFor(browser, name);

    await expect(concelhoRow(page, concelho)).toContainText(text, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) não vê o concelho de (.+) na árvore de locais$/u,
  async ({ browser }, name, concelho) => {
    const { page } = await actorFor(browser, name);

    await expect(
      page
        .getByRole("region", { name: "Escolher locais" })
        .getByRole("checkbox", { name: `concelho de ${concelho}`, exact: true }),
    ).toHaveCount(0, SHOW);
  },
);

Then(/^(?:a|o) (\p{L}+) vê marcad[oa] «([^»]+)»$/u, async ({ browser }, name, label) => {
  const { page } = await actorFor(browser, name);

  await expect(page.getByRole("checkbox", { name: label, exact: true })).toBeChecked(SHOW);
});

Then(/^(?:a|o) (\p{L}+) vê o filtro de locais «([^»]+)»$/u, async ({ browser }, name, text) => {
  const { page } = await actorFor(browser, name);

  await expect(page.getByRole("group", { name: "Filtro de locais" })).toContainText(text, SHOW);
});

Then(/^(?:a|o) (\p{L}+) não vê filtro de locais$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await expect(page.getByRole("group", { name: "Filtro de locais" })).toHaveCount(0, SHOW);
});

Then(/^(?:a|o) (\p{L}+) não tem locais marcados na árvore$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await expect(
    page.getByRole("region", { name: "Escolher locais" }).locator("input:checked"),
  ).toHaveCount(0, SHOW);
});
