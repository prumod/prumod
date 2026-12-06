import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";

const SHOW = { timeout: 30_000 };

const { When, Then } = createBdd();

function panelOf(page: Page) {
  return page.getByRole("region", { name: "Assistente" });
}

async function openOptions(page: Page) {
  const button = page.getByRole("button", { name: "Opções" });

  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();

  return page.getByRole("dialog", { name: "Opções" });
}

When(/^(?:a|o) (\p{L}+) abre «Opções»$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await openOptions(page);
});

When(/^(?:a|o) (\p{L}+) escolhe «([^»]+)» em «Opções»$/u, async ({ browser }, name, mode) => {
  const { page } = await actorFor(browser, name);
  const options = await openOptions(page);

  await options.getByRole("radio", { name: mode }).check();
  await expect(options.getByRole("radio", { name: mode })).toBeChecked(SHOW);
});

Then(
  /^(?:a|o) (\p{L}+) vê o modo das alterações do assistente com «([^»]+)» escolhido$/u,
  async ({ browser }, name, mode) => {
    const { page } = await actorFor(browser, name);
    const options = page.getByRole("dialog", { name: "Opções" });

    await expect(options.getByRole("radio", { name: mode })).toBeChecked(SHOW);
  },
);

Then(/^o modo das alterações do assistente continua «([^»]+)»$/u, async ({ browser }, mode) => {
  const { page } = await actorFor(browser, "Ana");
  const options = await openOptions(page);

  await expect(options.getByRole("radio", { name: mode })).toBeChecked(SHOW);
});

When(/^(?:a|o) (\p{L}+) pergunta ao assistente «([^»]+)»$/u, async ({ browser }, name, text) => {
  const { page } = await actorFor(browser, name);
  const panel = panelOf(page);

  await panel.getByLabel("Mensagem").fill(text);
  await panel.getByRole("button", { name: "Enviar" }).click();
});

Then(
  /^(?:a|o) (\p{L}+) vê no painel do assistente «Confirmar\?» com a alteração de «([^»]+)» para «([^»]+)» e os botões «Confirmar» e «Cancelar»$/u,
  async ({ browser }, name, before, after) => {
    const { page } = await actorFor(browser, name);
    const steps = panelOf(page).getByRole("list", { name: "Passos dados" });

    await expect(steps.getByText("Confirmar?", { exact: true })).toBeVisible(SHOW);
    await expect(steps).toContainText(`de ${before} para ${after}`);
    await expect(steps.getByRole("button", { name: "Confirmar", exact: true })).toBeVisible();
    await expect(steps.getByRole("button", { name: "Cancelar", exact: true })).toBeVisible();
  },
);

When(
  /^(?:a|o) (\p{L}+) clica em «([^»]+)» no painel do assistente$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);

    await panelOf(page).getByRole("button", { name: label, exact: true }).click();
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no painel do assistente o passo com a alteração de «([^»]+)» para «([^»]+)»$/u,
  async ({ browser }, name, before, after) => {
    const { page } = await actorFor(browser, name);
    const steps = panelOf(page).getByRole("list", { name: "Passos dados" });

    await expect(steps.getByRole("list", { name: "Alterações" })).toContainText(
      `de ${before} para ${after}`,
      SHOW,
    );
    await expect(steps.getByText("Confirmar?", { exact: true })).toHaveCount(0);
  },
);
