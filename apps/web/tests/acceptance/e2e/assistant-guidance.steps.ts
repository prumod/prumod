import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { insertLote } from "./discovery.steps.js";
import { actorFor } from "./support/actors.js";

const SHOW = { timeout: 30_000 };

const { Given, Then } = createBdd();

// Preconditions

Given(
  /^que o Prumod tem o concurso «([^»]+)», da entidade «([^»]+)», com o lote (\d+) em ([^,]+), ([^,]+), (.+)$/,
  async ({}, titulo, entidade, lote, distrito, concelho, freguesia) => {
    await insertLote(titulo, {
      "entidade adjudicante": entidade,
      lote,
      distrito,
      concelho,
      freguesia,
    });
  },
);

// Observations

Then(
  /^(?:a|o) (\p{L}+) vê pedidos sugeridos no painel do assistente, incluindo «([^»]+)» e «([^»]+)»$/u,
  async ({ browser }, name, first, second) => {
    const { page } = await actorFor(browser, name);

    const suggestions = page
      .getByRole("region", { name: "Assistente" })
      .getByRole("group", { name: "Pedidos sugeridos" });

    await expect(suggestions.getByRole("button", { name: first, exact: true })).toBeVisible(SHOW);
    await expect(suggestions.getByRole("button", { name: second, exact: true })).toBeVisible(SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) já não vê os pedidos sugeridos no painel do assistente$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    // The reply arrived, so the panel has settled: the suggestions are not just still loading.
    await expect(panel.getByRole("list", { name: "Passos dados" })).toBeVisible(SHOW);
    await expect(panel.getByRole("group", { name: "Pedidos sugeridos" })).toHaveCount(0);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no painel do assistente o passo executado antes da resposta$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    const steps = page
      .getByRole("region", { name: "Assistente" })
      .getByRole("list", { name: "Passos dados" })
      .first();

    await expect(steps).toBeVisible(SHOW);
    await expect(steps).toContainText("Procurar concurso", SHOW);

    // The reply text follows the step list in the assistant's bubble.
    await expect(steps.locator("xpath=following-sibling::div[1]")).toHaveText(/\S/, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê na resposta do assistente que «([^»]+)» está fora do raio de (\d+) km da empresa$/u,
  async ({ browser }, name, titulo, radius) => {
    const { page } = await actorFor(browser, name);

    const reply = page
      .getByRole("region", { name: "Assistente" })
      .getByRole("list", { name: "Passos dados" })
      .first()
      .locator("xpath=following-sibling::div[1]");

    await expect(reply).toContainText(titulo, SHOW);
    await expect(reply).toContainText("fora do raio", SHOW);
    await expect(reply).toContainText(`o raio da empresa é ${radius} km`, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) não vê «([^»]+)» na resposta do assistente$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await expect(
      page.getByRole("region", { name: "Assistente" }).getByRole("log", { name: "Conversa" }),
    ).not.toContainText(text);
  },
);
