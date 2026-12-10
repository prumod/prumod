import { expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { withLearnerPage } from "./assistant.steps.js";
import { actorFor, ORIGIN } from "./support/actors.js";
import { database } from "./support/database.js";
import { recordRefusalStatus, resetRefusalStatus } from "./support/refusal.js";

const SHOW = { timeout: 30_000 };

const { Before, Given, When, Then } = createBdd();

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

// The server's refusals of the two write endpoints of this slice. The request each one expects is
// learned from the page, then sent again straight to the server by a person, with another
// session, another origin or another person's change.

export type LearnedRequest = {
  url: string;
  headers: Record<string, string>;
  postData: string;
  /** The change the learned confirmation answers, to swap for another person's. */
  stepId?: string;
};

const EXTERNAL_ORIGIN = "https://origem-externa.exemplo";

const learned = new Map<"mode" | "confirmation", LearnedRequest>();

/** Takes the next write the page makes to the server and drops it, so nothing is applied. */
export async function captureNextWrite(page: Page, act: () => Promise<void>) {
  let resolveCaptured: (found: LearnedRequest) => void = () => {};

  const captured = new Promise<LearnedRequest>((resolve) => {
    resolveCaptured = resolve;
  });

  await page.route("**/_serverFn/**", async (route) => {
    const found = route.request();

    if (found.method() !== "POST") return route.continue();

    const { cookie: _cookie, origin: _origin, ...headers } = await found.allHeaders();

    resolveCaptured({ url: found.url(), headers, postData: found.postData() ?? "" });

    return route.abort();
  });

  await act();

  return captured;
}

async function learnModeRequest(browser: Browser, request: APIRequestContext) {
  return withLearnerPage(browser, request, async (page) => {
    const options = await openOptions(page);

    await expect(options.getByRole("radio", { name: "Desligado" })).toBeEnabled(SHOW);

    return captureNextWrite(page, async () => {
      // The server never answers, so the radio does not stay checked: click without waiting for it.
      await options.getByRole("radio", { name: "Desligado" }).click();
    });
  });
}

async function learnConfirmationRequest(browser: Browser, request: APIRequestContext) {
  return withLearnerPage(browser, request, async (page) => {
    const panel = panelOf(page);

    await panel.getByLabel("Mensagem").fill("muda o nome da empresa para Prumod Leiria");
    await panel.getByRole("button", { name: "Enviar" }).click();
    await expect(panel.getByRole("button", { name: "Confirmar", exact: true })).toBeVisible(SHOW);

    const stepId = await pendingStepIdOf("user-assistant-learner");

    const found = await captureNextWrite(page, () =>
      panel.getByRole("button", { name: "Confirmar", exact: true }).click(),
    );

    // Only the learner's rows: another person's pending change may already exist (it cascades
    // from the conversation to its messages, runs and steps).
    await database().query("DELETE FROM conversation WHERE owner_user_id = $1", [
      "user-assistant-learner",
    ]);
    await database().query("DELETE FROM assistant_usage WHERE user_id = $1", [
      "user-assistant-learner",
    ]);

    return { ...found, stepId };
  });
}

async function pendingStepIdOf(userId: string) {
  const { rows } = await database().query(
    `SELECT step.id FROM assistant_step step
       JOIN assistant_run run ON run.id = step.run_id
       JOIN conversation_message message ON message.id = run.message_id
       JOIN conversation ON conversation.id = message.conversation_id
      WHERE conversation.owner_user_id = $1 AND step.confirmation = 'pending'`,
    [userId],
  );

  return String(rows[0]?.id);
}

async function modeRequest(browser: Browser, request: APIRequestContext) {
  const known = learned.get("mode") ?? (await learnModeRequest(browser, request));

  learned.set("mode", known);

  return known;
}

async function confirmationRequest(browser: Browser, request: APIRequestContext) {
  const known = learned.get("confirmation") ?? (await learnConfirmationRequest(browser, request));

  learned.set("confirmation", known);

  return known;
}

async function sendDirectly(
  browser: Browser,
  name: string,
  known: LearnedRequest,
  postData: string,
  origin: string,
) {
  const { context } = await actorFor(browser, name);

  const response = await context.request.post(known.url, {
    headers: { ...known.headers, origin },
    data: postData,
    maxRedirects: 0,
  });

  recordRefusalStatus(response.status());
  await response.dispose();
}

Before(() => {
  resetRefusalStatus();
});

When(
  /^(?:a|o) (\p{L}+) envia ao servidor, diretamente, (a escolha|uma escolha inválida) do modo das alterações do assistente( com origem externa)?$/u,
  async ({ browser, request }, name, which, external) => {
    const known = await modeRequest(browser, request);

    // The mode «Desligado» travels as «off»; «on» is none of the modes.
    const postData =
      which === "a escolha" ? known.postData : known.postData.replace('"off"', '"on"');

    expect(postData).not.toBe(which === "a escolha" ? "" : known.postData);
    await sendDirectly(browser, name, known, postData, external ? EXTERNAL_ORIGIN : ORIGIN);
  },
);

When(
  /^(?:a|o) (\p{L}+) envia ao servidor, diretamente, a confirmação de alterações do assistente( com origem externa)?$/u,
  async ({ browser, request }, name, external) => {
    const known = await confirmationRequest(browser, request);

    await sendDirectly(browser, name, known, known.postData, external ? EXTERNAL_ORIGIN : ORIGIN);
  },
);

When(
  /^(?:a|o) (\p{L}+) envia ao servidor, diretamente, a confirmação da alteração pendente d(?:a|o) (\p{L}+)$/u,
  async ({ browser, request }, name, owner) => {
    const known = await confirmationRequest(browser, request);
    const ownerStepId = await pendingStepIdOf("user-" + owner.toLowerCase());

    // The learned confirmation answers the learner's change; this one answers the owner's.
    await sendDirectly(
      browser,
      name,
      known,
      known.postData.replaceAll(known.stepId ?? "", ownerStepId),
      ORIGIN,
    );
  },
);

Then(
  /^a alteração do nome d(?:a|o) (\p{L}+) continua à espera de resposta$/u,
  async ({}, owner) => {
    const company = await database().query("SELECT name FROM company");

    expect(await pendingStepIdOf("user-" + owner.toLowerCase())).not.toBe("undefined");
    expect(company.rows[0]?.name).toBe("Prumod de teste");
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no painel do assistente a alteração de «([^»]+)» para «([^»]+)» como «Não confirmada»$/u,
  async ({ browser }, name, before, after) => {
    const { page } = await actorFor(browser, name);

    const step = panelOf(page)
      .getByRole("listitem")
      .filter({ hasText: `de ${before} para ${after}` })
      // The step, not the line of its changes inside it.
      .first();

    await expect(step).toContainText("(Não confirmada)", SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) não vê os botões «Confirmar» e «Cancelar» no painel do assistente$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const panel = panelOf(page);

    await expect(panel.getByRole("button", { name: "Confirmar", exact: true })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Cancelar", exact: true })).toHaveCount(0);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no cabeçalho da descoberta o nome «([^»]+)»$/u,
  async ({ browser }, name, company) => {
    const { page } = await actorFor(browser, name);
    const profile = page.locator('dl[aria-label="Perfil da empresa"]');

    await expect(
      profile.locator('xpath=.//dt[normalize-space()="Nome"]/following-sibling::dd'),
    ).toHaveText(company, SHOW);
  },
);

Given(
  /^a resposta à próxima confirmação d[ao] (\p{L}+) perde-se depois de o servidor a guardar$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    let lost = false;

    // The confirmation reaches the server, which applies and stores it; its answer never reaches
    // the page, which gets an error instead.
    await page.route("**/_serverFn/**", async (route) => {
      const request = route.request();

      if (lost || request.method() !== "POST" || !(request.postData() ?? "").includes("answers")) {
        return route.fallback();
      }

      lost = true;
      await route.fetch();

      return route.fulfill({ status: 500, body: "A resposta perdeu-se." });
    });
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no painel do assistente o aviso «([^»]+)»$/u,
  async ({ browser }, name, notice) => {
    const { page } = await actorFor(browser, name);

    await expect(panelOf(page).getByText(notice, { exact: true })).toBeVisible(SHOW);
  },
);
