import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor, ORIGIN } from "./support/actors.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

/**
 * The cookie that makes the local test Worker's scripted model answer as unavailable for this
 * browser, with the given reason (`createServices` in apps/web/src/compositionRoot.server.ts).
 */
const SCRIPTED_MODEL_UNAVAILABLE_COOKIE = "prumod-test-model-unavailable";

/**
 * The reason the scripted model gives for each «motivo do modelo».
 *
 * RECORD (#268 production checkpoint, decisions.md #268-2): add «limite mensal de gastos com o
 * modelo esgotado» (spendLimit) and «limite diário de utilização do modelo esgotado» (dailyLimit)
 * once their recorded provider responses are recognised, then uncomment their rows in
 * features/assistant/assistant-limits.feature.
 */
const unavailableReasons = new Map([["erro do modelo que não se reconhece", "error"]]);

// Preconditions

Given(
  /^que o modelo do assistente responde com «([^»]+)»$/u,
  async ({ browser }, motive: string) => {
    const reason = unavailableReasons.get(motive);

    if (reason === undefined) throw new Error(`No scripted model answer for «${motive}».`);

    // The person of these scenarios; the cookie reaches only her browser.
    const { context } = await actorFor(browser, "Ana");

    await context.addCookies([
      { name: SCRIPTED_MODEL_UNAVAILABLE_COOKIE, value: reason, url: ORIGIN },
    ]);
  },
);

// Actions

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

// Observations

// The HTTP status that the assistant's refusals shown in the panel answer with (#342): the server sets
// it and still returns the refusal as data, so the panel shows the message of a request that resolves.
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

// The local test stage answers with the scripted model: the page names no provider, and says so.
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
