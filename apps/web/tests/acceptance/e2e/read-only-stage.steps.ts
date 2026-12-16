import { expect, type BrowserContext, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createTestApplication, type TestApplication } from "../../support/testSupport.js";

// The browser scenarios of features/access/read-only-stage.feature need Workers configured
// like testing's and demo's (READ_ONLY, no Google client), so each starts its own beside the suite's,
// on its own disposable database, once per scenario. The backend scenarios are bound in
// apps/web/tests/acceptance/integration/read-only-stage.feature.test.ts.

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
});

Given(
  /^que a aplicação corre em (testing|demo) com os concursos fictícios$/,
  async ({ browser, $testInfo }, stage: "testing" | "demo") => {
    // Starting the compiled Worker takes longer than a step's default.
    $testInfo.setTimeout(240_000);

    readOnlyStage = await createTestApplication(0, undefined, stage);
    await readOnlyStage.reset();

    // The fictional concursos around Leiria, written by the script that `bun run dev:db` and the
    // demo deploy run.
    const seeded = spawnSync("bun", ["scripts/seedLocalDiscovery.ts"], {
      cwd: fileURLToPath(new URL("../../../", import.meta.url)),
      env: { ...process.env, DATABASE_URL: readOnlyStage.ownerURL },
      encoding: "utf8",
    });

    if (seeded.status !== 0) throw new Error("The fictional seed failed: " + seeded.stderr);

    context = await browser.newContext({ baseURL: readOnlyStage.origin });
    page = await context.newPage();
  },
);

When("o convidado escolhe «Entrar como convidado \\(só leitura)»", async () => {
  const guest = guestPage();

  await guest.goto("/");
  // The read-only stage offers no Google sign-in and no choice of access.
  await expect(guest.getByRole("button", { name: "Entrar com Google" })).toHaveCount(0);
  await guest.getByRole("button", { name: "Entrar como convidado (só leitura)" }).click();
});

Then("o convidado vê os lotes dentro do raio sem «Alterar» a categoria", async () => {
  const guest = guestPage();

  await expect(guest.getByRole("heading", { name: "Concursos dentro do raio" })).toBeVisible(SHOW);
  await expect(guest.locator("tr[data-lote-id]").first()).toBeVisible(SHOW);
  await expect(guest.getByRole("button", { name: "Opções" })).toHaveCount(0);
  await expect(guest.getByRole("button", { name: /^Alterar a categoria/ })).toHaveCount(0);

  // A selected lote offers «Abrir», and no «Comentar».
  await guest.locator("tr[data-lote-id]").first().click();
  await expect(guest.getByRole("toolbar", { name: "Seleção de lotes" })).toBeVisible(SHOW);
  await expect(
    guest.getByRole("toolbar", { name: "Seleção de lotes" }).getByRole("button", {
      name: "Comentar",
    }),
  ).toHaveCount(0);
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

When("o convidado escolhe «Quantos lotes há?» sem ligação à Internet", async () => {
  const guest = guestPage();
  const assistant = guest.getByRole("region", { name: "Assistente" });

  await expect(assistant).toBeVisible(SHOW);
  await guest.context().setOffline(true);
  await assistant.getByRole("button", { name: "Quantos lotes há?" }).click();
});

Then("o assistente responde com o número de lotes da tabela", async () => {
  const guest = guestPage();
  const count = await guest.locator("tr[data-lote-id]").count();

  await expect(guest.getByRole("log", { name: "Conversa" })).toContainText(`${count} lotes`);
});

Then("o convidado pode enviar uma mensagem e limpar a conversa", async () => {
  const guest = guestPage();
  const assistant = guest.getByRole("region", { name: "Assistente" });
  const question = "Quantos lotes há na tabela?";

  await assistant.getByRole("textbox", { name: "Mensagem" }).fill(question);
  await assistant.getByRole("button", { name: "Enviar" }).click();
  await expect(assistant).toContainText(question);
  await assistant.getByRole("button", { name: "Nova conversa" }).click();
  await expect(assistant.getByRole("log", { name: "Conversa" })).toBeEmpty();
  await guest.context().setOffline(false);
});
