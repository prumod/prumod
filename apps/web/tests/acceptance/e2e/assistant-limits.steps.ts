import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { ORIGIN } from "./support/browsers.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

const SCRIPTED_MODEL_UNAVAILABLE_COOKIE = "prumod-test-model-unavailable";

const unavailableReasons = new Map([["erro do modelo que não se reconhece", "error"]]);

Given(
  /^que o modelo do assistente responde com «([^»]+)»$/u,
  async ({ browser }, motive: string) => {
    const reason = unavailableReasons.get(motive);

    if (reason === undefined) throw new Error(`No scripted model answer for «${motive}».`);

    const { context } = await actorFor(browser, "Ana");

    await context.addCookies([
      { name: SCRIPTED_MODEL_UNAVAILABLE_COOKIE, value: reason, url: ORIGIN },
    ]);
  },
);

When(
  /^(?:a|o) (\p{L}+) pergunta ao assistente «([^»]+)»$/u,
  async ({ browser }, name: string, text: string) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    await panel.getByLabel("Mensagem").fill(text);
    await panel.getByRole("button", { name: "Enviar" }).click();
  },
);

When(/^(?:a|o) (\p{L}+) abre a página de privacidade$/u, async ({ browser }, name: string) => {
  const { page } = await actorFor(browser, name);

  await page.goto("/privacy");
});

const refusalStatus = new Map([["O assistente não está disponível agora.", 503]]);

Then(
  /^(?:a|o) (\p{L}+) vê no painel do assistente «([^»]+)»$/u,
  async ({ browser }, name: string, text: string) => {
    const actor = await actorFor(browser, name);
    const panel = actor.page.getByRole("region", { name: "Assistente" });

    await expect(panel.getByRole("alert")).toHaveText(text, SHOW);

    const status = refusalStatus.get(text);

    if (status === undefined) return;

    const refused = actor.serverFnResponses.filter((response) => response.status >= 400);

    expect(refused.map((response) => response.status)).toEqual([status]);
  },
);

Then(
  /^a página de privacidade diz que o assistente não envia as mensagens a nenhum fornecedor externo$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");
    const assistantSection = page.getByRole("heading", { name: "Assistente" }).locator("xpath=..");

    await expect(page.getByRole("heading", { name: "Assistente" })).toBeVisible(SHOW);
    await expect(assistantSection).toContainText("a nenhum fornecedor externo");
    await expect(assistantSection).not.toContainText("Workers AI");
    await expect(assistantSection).not.toContainText("Anthropic");
  },
);
