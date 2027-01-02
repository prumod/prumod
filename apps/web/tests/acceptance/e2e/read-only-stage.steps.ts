import { expandAllGroups } from "./support/groups.js";
import { assertNoCspViolations, attachCspMonitor } from "./support/actors.js";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { storedState } from "../../support/readOnlyState.js";
import { serverFunctionId } from "../../support/serverFunctions.js";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";
import { ownClientAddress } from "../../support/clientAddress.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then, After } = createBdd();

let readOnlyStage: TestApplication | undefined;
let context: BrowserContext | undefined;
let page: Page | undefined;

function guestPage() {
  if (!page) throw new Error("The guest has no browser in this scenario.");

  return page;
}

After(async () => {
  await context?.close();
  context = undefined;
  page = undefined;
  await readOnlyStage?.close();
  readOnlyStage = undefined;
  assertNoCspViolations();
});

Given(
  /^que a aplicação corre em (testing|demo) com os concursos fictícios$/,
  async ({ browser, $testInfo }, stage: "testing" | "demo") => {
    $testInfo.setTimeout(240_000);

    readOnlyStage = await createTestApplication(0, undefined, stage);
    await readOnlyStage.reset();

    const seeded = spawnSync("bun", ["scripts/seedLocalDiscovery.ts"], {
      cwd: fileURLToPath(new URL("../../../", import.meta.url)),
      env: { ...process.env, DATABASE_URL: readOnlyStage.ownerURL },
      encoding: "utf8",
    });

    if (seeded.status !== 0) throw new Error("The fictional seed failed: " + seeded.stderr);

    context = await browser.newContext({
      baseURL: readOnlyStage.origin,
      extraHTTPHeaders: ownClientAddress(),
    });
    await attachCspMonitor(context, "read-only-guest");
    page = await context.newPage();
  },
);

When("o convidado escolhe «Entrar como convidado \\(só leitura)»", async () => {
  const guest = guestPage();

  await guest.goto("/");
  await expect(guest.getByRole("button", { name: "Entrar com Google" })).toHaveCount(0);
  await guest.getByRole("button", { name: "Entrar como convidado (só leitura)" }).click();
});

Then("o convidado vê os lotes dentro do raio sem «Alterar» a categoria", async () => {
  const guest = guestPage();

  await expect(guest.getByRole("heading", { name: "Concursos dentro do raio" })).toBeVisible(SHOW);
  await expandAllGroups(guest);
  await expect(guest.locator("tr[data-lote-id]").first()).toBeVisible(SHOW);
  await expect(guest.getByRole("button", { name: "Opções" })).toHaveCount(0);
  await expect(guest.getByRole("button", { name: /^Alterar a categoria/ })).toHaveCount(0);

  await guest.locator("tr[data-lote-id]").first().click();
  await expect(guest.getByRole("toolbar", { name: "Seleção de lotes" })).toBeVisible(SHOW);
  await expect(
    guest.getByRole("toolbar", { name: "Seleção de lotes" }).getByRole("button", {
      name: "Comentar",
    }),
  ).toHaveCount(0);

  await guest
    .getByRole("button", { name: /^Consultar o concurso/ })
    .first()
    .click();
  await expect(guest.getByRole("button", { name: "← Voltar à lista" })).toBeVisible(SHOW);
  await expect(guest.getByRole("button", { name: /^Alterar a categoria/ })).toHaveCount(0);

  await guest
    .locator('[data-citable="titulo"]')
    .first()
    .evaluate((element) => {
      const range = document.createRange();

      range.selectNodeContents(element);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    });
  await expect(guest.getByRole("button", { name: "Citar excerto", exact: true })).toHaveCount(0);
  await guest.getByRole("button", { name: "← Voltar à lista" }).click();
  await expect(guest.getByRole("button", { name: "← Voltar à lista" })).toHaveCount(0, SHOW);
});

Then("o perfil da empresa mostra os dados sem «Guardar perfil»", async () => {
  const guest = guestPage();

  await guest.goto("/empresa");
  await expect(guest.getByRole("heading", { name: "Perfil da empresa" })).toBeVisible(SHOW);
  await expect(guest.getByLabel("Nome")).toBeDisabled();
  await expect(guest.getByRole("button", { name: "Guardar perfil" })).toHaveCount(0);
});

Then("não vê o assistente", async () => {
  await expect(guestPage().getByRole("region", { name: "Assistente" })).toHaveCount(0);
});

let before: Awaited<ReturnType<typeof storedState>>;

When("o convidado escolhe «Concursos até 30 km» no assistente", async () => {
  const guest = guestPage();
  const assistant = guest.getByRole("region", { name: "Assistente" });

  if (!readOnlyStage) throw new Error("Missing demo application.");

  before = await storedState(readOnlyStage);
  const endpoint = "/_serverFn/" + serverFunctionId("sendMessage");

  const reply = guest.waitForResponse(
    (response) => response.url().endsWith(endpoint) && response.request().method() === "POST",
    SHOW,
  );

  await assistant.getByRole("button", { name: "Concursos até 30 km" }).click();
  expect((await reply).status()).toBe(200);
});

Then("o assistente devolve os concursos da pesquisa no servidor", async () => {
  const log = guestPage().getByRole("log", { name: "Conversa" });

  await expect(log).toContainText(/Encontrei \d+ concursos? .* até 30 km/, SHOW);
  await expect(log.getByRole("list", { name: "Passos dados" })).toBeVisible();
  await expect(log.getByRole("button", { name: /Reverter/ })).toHaveCount(0);
});

Then("a conversa não aparece noutro separador", async () => {
  const other = await guestPage().context().newPage();

  try {
    await other.goto("/");
    const assistant = other.getByRole("region", { name: "Assistente" });

    await expect(assistant.getByRole("button", { name: "Concursos até 30 km" })).toBeEnabled(SHOW);
    await expect(assistant.getByRole("log", { name: "Conversa" })).not.toContainText("Encontrei");
  } finally {
    await other.close();
  }
});

async function askDemo(text: string) {
  const panel = guestPage().getByRole("region", { name: "Assistente" });
  await panel.getByRole("textbox", { name: "Mensagem" }).fill(text);
  await panel.getByRole("button", { name: "Enviar" }).click();
  await expect(panel.getByRole("log", { name: "Conversa" })).toContainText(text, SHOW);
  await expect(panel.getByRole("button", { name: "Nova conversa" })).toBeEnabled(SHOW);
}

Then("o convidado pode alterar a vista e limpar a conversa", async () => {
  const guest = guestPage();
  const assistant = guest.getByRole("region", { name: "Assistente" });
  await askDemo("Mostra só concursos até 20 km");
  await expect(guest).toHaveURL(/distanceKm=20/, SHOW);
  await expect(assistant.getByRole("log", { name: "Conversa" })).toContainText("Encontrei");
  await assistant.getByRole("button", { name: "Nova conversa" }).click();
  await expect(assistant.getByRole("button", { name: "Concursos até 30 km" })).toBeEnabled();
  await expect(assistant.getByRole("log", { name: "Conversa" })).not.toContainText("Encontrei");
});

Then("o assistente não altera a empresa nem guarda dados do convidado", async () => {
  if (!readOnlyStage) throw new Error("Missing demo application.");

  await askDemo("Muda o nome da empresa para Outro nome");
  await expect(guestPage().getByRole("log", { name: "Conversa" })).toContainText(
    "Esta demonstração é só de leitura.",
    SHOW,
  );
  await expect(guestPage().getByRole("button", { name: "Confirmar", exact: true })).toHaveCount(0);
  expect(await storedState(readOnlyStage)).toEqual(before);
});
