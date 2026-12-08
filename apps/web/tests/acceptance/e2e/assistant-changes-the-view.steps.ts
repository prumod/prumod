import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { insertLote } from "./discovery.steps.js";
import { actorFor } from "./support/actors.js";

const SHOW = { timeout: 30_000 };

const { Before, After, Given, When, Then } = createBdd();

const RESULT_BUTTON = "Mostrar o resultado do assistente";

/** Lets the server answer the request the page holds; null when none is held. */
let releaseHeldRequest: (() => void) | undefined;

Before(() => {
  releaseHeldRequest = undefined;
  releaseHeldListing = undefined;
  historyLengthBefore = undefined;
});

After(() => {
  releaseHeldRequest?.();
  releaseHeldRequest = undefined;
  releaseHeldListing?.();
  releaseHeldListing = undefined;
});

/** How many entries the browser's history had when the scenario noted it. */
let historyLengthBefore: number | undefined;

function panelOf(page: Page) {
  return page.getByRole("region", { name: "Assistente" });
}

/** The server holds its answer to the assistant's request until the scenario lets it go. */
async function holdTheServer(page: Page) {
  const released = new Promise<void>((resolve) => {
    releaseHeldRequest = resolve;
  });

  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().method() === "POST") await released;

    await route.continue();
  });
}

/** Lets the server answer the listing read that the page holds; null when none is held. */
let releaseHeldListing: (() => void) | undefined;

/** The errors that the page left unhandled, by page. */
const unhandledErrors = new WeakMap<Page, string[]>();

function watchUnhandledErrors(page: Page) {
  const errors: string[] = [];

  unhandledErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
}

/** A read of the lotes sorted by prazo de entrega: a GET of a server function that names it. */
const isDeadlineListing = (request: { method(): string; url(): string }) =>
  request.method() === "GET" &&
  request.url().includes("_serverFn") &&
  request.url().includes("deadline");

/** The server holds its answer to the listing sorted by prazo de entrega until the scenario lets it go. */
async function holdTheDeadlineListing(page: Page) {
  const released = new Promise<void>((resolve) => {
    releaseHeldListing = resolve;
  });

  await page.route("**/_serverFn/**", async (route) => {
    if (!isDeadlineListing(route.request())) return route.fallback();

    await released;

    return route.continue();
  });
}

async function send(page: Page, text: string) {
  const panel = panelOf(page);

  await panel.getByLabel("Mensagem").fill(text);
  await panel.getByRole("button", { name: "Enviar" }).click();
}

async function waitForTheReply(page: Page) {
  await expect(panelOf(page).getByRole("list", { name: "Passos dados" })).toBeVisible(SHOW);
}

async function sortByDeadlineWhileTheServerHolds(page: Page) {
  await page.getByLabel("Ordenar por").selectOption({ label: "Prazo de entrega" });
  await expect.poll(() => new URL(page.url()).searchParams.get("sort"), SHOW).toBe("deadline");

  releaseHeldRequest?.();
  releaseHeldRequest = undefined;
  await waitForTheReply(page);
}

// Preconditions

Given(
  /^que o Prumod tem o concurso «([^»]+)» com o lote 1 em Leiria, Pombal, Todas$/,
  async ({}, titulo) => {
    await insertLote(titulo, {
      lote: "1",
      distrito: "Leiria",
      concelho: "Pombal",
      freguesia: "Todas",
    });
  },
);

Given(
  /^que (?:a|o) (\p{L}+) enviou ao assistente o pedido «([^»]+)» e o servidor ainda não respondeu$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await holdTheServer(page);
    await send(page, text);
    await expect(panelOf(page).getByRole("status")).toHaveText("a trabalhar…", SHOW);
  },
);

Given(
  /^(?:a|o) (\p{L}+) enviou ao assistente o pedido «([^»]+)» e o filtro de distância mostra (\d+) km$/u,
  async ({ browser }, name, text, km) => {
    const { page } = await actorFor(browser, name);

    await send(page, text);
    await waitForTheReply(page);
    await expect(page.getByRole("slider", { name: /Distância até/ })).toHaveValue(String(km), SHOW);
  },
);

Given(
  /^(?:a|o) (\p{L}+) enviou ao assistente o pedido «([^»]+)» e a comparação mostra os (\d+) lotes$/u,
  async ({ browser }, name, text, count) => {
    const { page } = await actorFor(browser, name);

    await send(page, text);
    await waitForTheReply(page);
    await expect(
      page
        .getByRole("region", { name: "Comparação", exact: true })
        .getByRole("heading", { name: `Comparação de ${count} lotes` }),
    ).toBeVisible(SHOW);
  },
);

Given(
  /^(?:a|o) (\p{L}+) enviou ao assistente o pedido «([^»]+)» e a consulta mostra o concurso «([^»]+)»$/u,
  async ({ browser }, name, text, titulo) => {
    const { page } = await actorFor(browser, name);

    await send(page, text);
    await waitForTheReply(page);
    await expect(page.getByRole("region", { name: titulo })).toBeVisible(SHOW);
  },
);

Given(
  /^(?:a|o) (\p{L}+) enviou ao assistente o pedido «([^»]+)» e vê o ecrã do perfil da empresa$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await send(page, text);
    await expect(page.getByRole("heading", { name: "Perfil da empresa" })).toBeVisible(SHOW);
    await expect(page).toHaveURL(/\/empresa$/, SHOW);
  },
);

Given(
  /^(?:a|o) (\p{L}+) mudou a ordem da descoberta para prazo de entrega enquanto o assistente trabalhava no pedido «([^»]+)»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await holdTheServer(page);
    await send(page, text);
    await expect(panelOf(page).getByRole("status")).toHaveText("a trabalhar…", SHOW);
    await sortByDeadlineWhileTheServerHolds(page);
    await expect(panelOf(page).getByRole("button", { name: RESULT_BUTTON })).toBeVisible(SHOW);
  },
);

Given(
  /^o servidor retém a leitura da lista ordenada por prazo de entrega$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");

    await holdTheDeadlineListing(page);
  },
);

Given(
  /^o servidor falha a leitura da lista ordenada por prazo de entrega$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");

    watchUnhandledErrors(page);

    await page.route("**/_serverFn/**", (route) =>
      isDeadlineListing(route.request()) ? route.abort() : route.fallback(),
    );
  },
);

// Actions

When(
  /^(?:a|o) (\p{L}+) ordena a descoberta por prazo de entrega antes de o servidor responder ao pedido$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await sortByDeadlineWhileTheServerHolds(page);
  },
);

When(
  /^(?:a|o) (\p{L}+) vai para o perfil da empresa antes de o servidor responder ao pedido$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await page.getByRole("link", { name: "Editar perfil" }).click();
    await expect(page.getByRole("heading", { name: "Perfil da empresa" })).toBeVisible(SHOW);
  },
);

When(/^o servidor responde à leitura da lista$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  const answered = page.waitForResponse((response) => isDeadlineListing(response.request()), SHOW);

  releaseHeldListing?.();
  releaseHeldListing = undefined;
  await answered;
  // Two frames let the page act on the answer, if it is going to.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
});

When(/^o servidor responde ao pedido d(?:a|o) (\p{L}+)$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  const answered = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().includes("_serverFn"),
    SHOW,
  );

  releaseHeldRequest?.();
  releaseHeldRequest = undefined;
  await answered;
  // Two frames let the page act on the reply, if it is going to.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
});

Given(
  /^(?:a|o) (\p{L}+) anotou quantas entradas tem o histórico do navegador$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    historyLengthBefore = await page.evaluate(() => history.length);
  },
);

When(
  /^(?:a|o) (\p{L}+) envia ao assistente o pedido «([^»]+)» e espera pela resposta$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);
    const answered = (await panelOf(page).getByRole("list", { name: "Passos dados" }).count()) + 1;

    await send(page, text);
    await expect(panelOf(page).getByRole("list", { name: "Passos dados" })).toHaveCount(
      answered,
      SHOW,
    );
  },
);

When(
  /^(?:a|o) (\p{L}+) clica em «Mostrar o resultado do assistente»$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await panelOf(page).getByRole("button", { name: RESULT_BUTTON }).click();
  },
);

// Observations

Then(
  /^(?:a|o) (\p{L}+) vê no painel do assistente o passo «([^»]+)»$/u,
  async ({ browser }, name, effect) => {
    const { page } = await actorFor(browser, name);

    await expect(panelOf(page).getByRole("list", { name: "Passos dados" }).first()).toContainText(
      effect,
      SHOW,
    );
  },
);

Then(
  /^o histórico do navegador d(?:a|o) (\p{L}+) tem as mesmas entradas de antes$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    expect(historyLengthBefore).toBeDefined();
    expect(await page.evaluate(() => history.length)).toBe(historyLengthBefore);
  },
);

Then(/^(?:a|o) (\p{L}+) vê a descoberta$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await expect(page.getByRole("heading", { name: "Concursos dentro do raio" })).toBeVisible(SHOW);
  await expect(page).not.toHaveURL(/\/empresa$/, SHOW);
});

Then(
  /^(?:a|o) (\p{L}+) continua no perfil da empresa, sem filtros no endereço$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await expect(page.getByRole("heading", { name: "Perfil da empresa" })).toBeVisible(SHOW);
    expect(new URL(page.url()).pathname).toBe("/empresa");
    expect(new URL(page.url()).search).toBe("");
  },
);

Then(/^a página não regista nenhum erro por tratar$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  // Two frames let a late rejection reach the page's error handler.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

  expect(unhandledErrors.get(page) ?? []).toEqual([]);
});
