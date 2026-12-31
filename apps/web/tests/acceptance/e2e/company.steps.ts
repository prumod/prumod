import { showLotes } from "./support/groups.js";
import { expect, type Browser } from "@playwright/test";
import { createBdd, type DataTable } from "playwright-bdd";
import { addSessionCookies, signInWithFakeGoogle } from "../../support/testAuth.js";
import { actorFor, attachCspMonitor, ORIGIN } from "./support/actors.js";
import { database } from "./support/database.js";
import { recordRefusalStatus, resetRefusalStatus } from "./support/refusal.js";
import { ownClientAddress } from "../../support/clientAddress.js";

const SHOW = { timeout: 30_000 };

const { Before, After, When, Then } = createBdd();

let updateCompanyRequest:
  | { url: string; headers: Record<string, string>; postData: string }
  | undefined;

async function resetCompanyToDefault() {
  await database().query("DELETE FROM company_alvara");
  await database().query(
    `UPDATE company
        SET name = 'Prumod de teste',
            morada = 'Rua de teste, 1',
            radius_km = 50`,
  );
}

Before(async () => {
  resetRefusalStatus();
  await resetCompanyToDefault();
});

After(async () => {
  await resetCompanyToDefault();
});

async function learnUpdateCompanyRequest(
  browser: Browser,
  request: Parameters<typeof signInWithFakeGoogle>[0],
) {
  const identity = {
    sub: "google-company-learner",
    email: "company-learner@exemplo.test",
    emailVerified: true,
    name: "Company Learner",
  };

  await database().query(
    'INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true) ON CONFLICT (id) DO NOTHING',
    ["user-company-learner", identity.name, identity.email],
  );
  await database().query(
    `INSERT INTO account (id, "accountId", "providerId", "userId")
     VALUES ('account-company-learner', $1, 'google', 'user-company-learner')
     ON CONFLICT (id) DO NOTHING`,
    [identity.sub],
  );
  await database().query(
    `INSERT INTO user_access (user_id, administrator, approved, status, company_id)
     VALUES ('user-company-learner', false, true, 'approved', (SELECT id FROM company LIMIT 1))
     ON CONFLICT (user_id) DO NOTHING`,
  );

  const cookies = await signInWithFakeGoogle(request, ORIGIN, identity);

  const context = await browser.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: ownClientAddress(),
  });

  await attachCspMonitor(context, "company-learner");

  try {
    await addSessionCookies(context, ORIGIN, cookies);
    const page = await context.newPage();

    await page.goto("/empresa");
    await expect(page.getByLabel("Raio de pesquisa (km)")).toBeVisible(SHOW);
    await page.getByLabel("Raio de pesquisa (km)").fill("42");

    const requested = page.waitForRequest(
      (each) => each.method() === "POST" && each.url().includes("/_serverFn/"),
      SHOW,
    );

    await page.getByRole("button", { name: "Guardar perfil" }).click();

    const found = await requested;
    const { cookie: _cookie, origin: _origin, ...headers } = await found.allHeaders();
    const postData = found.postData() ?? "";

    await expect(page.getByRole("status")).toContainText("Perfil da empresa atualizado", SHOW);
    await resetCompanyToDefault();

    return { url: found.url(), headers, postData };
  } finally {
    await context.close();
  }
}

When(/^(?:a|o) (\p{L}+) abre o perfil da empresa$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.goto("/empresa");
});

When(
  /^(?:a|o) (\p{L}+) guarda o perfil da empresa no formulário com:$/u,
  async ({ browser }, name, table: DataTable) => {
    const { page } = await actorFor(browser, name);

    await page.goto("/empresa");
    await expect(page.getByLabel("Nome")).toBeVisible(SHOW);

    for (const [field, value] of table.raw()) {
      if (field === "campo") continue;

      if (field === "nome") await page.getByLabel("Nome").fill(value!);
      else if (field === "morada") await page.getByLabel("Morada").fill(value!);
      else if (field === "raio") await page.getByLabel("Raio de pesquisa (km)").fill(value!);
      else if (field === "alvará") {
        for (const pair of value!.split(",")) {
          const [subcategoria, classe] = pair.trim().split(":");

          await page
            .getByLabel(`Classe da subcategoria ${subcategoria!.trim()}`, { exact: true })
            .selectOption(classe!.trim());
        }
      } else throw new Error("Unknown company form field: " + field);
    }

    await page.getByRole("button", { name: "Guardar perfil" }).click();
    await expect(page.getByRole("status")).toContainText("Perfil da empresa atualizado", SHOW);
  },
);

When(
  /^(?:a|o) (\p{L}+) envia uma alteração de perfil da empresa ao servidor$/u,
  async ({ browser, request }, name) => {
    const actor = await actorFor(browser, name);

    updateCompanyRequest ??= await learnUpdateCompanyRequest(browser, request);

    const response = await actor.context.request.post(updateCompanyRequest.url, {
      headers: { ...updateCompanyRequest.headers, origin: ORIGIN },
      data: updateCompanyRequest.postData,
      maxRedirects: 0,
    });

    recordRefusalStatus(response.status());
    await response.dispose();
  },
);

When(
  /^(?:a|o) (\p{L}+) envia uma alteração de perfil da empresa ao servidor com origem externa$/u,
  async ({ browser, request }, name) => {
    const actor = await actorFor(browser, name);

    updateCompanyRequest ??= await learnUpdateCompanyRequest(browser, request);

    const response = await actor.context.request.post(updateCompanyRequest.url, {
      headers: { ...updateCompanyRequest.headers, origin: "https://origem-externa.exemplo" },
      data: updateCompanyRequest.postData,
      maxRedirects: 0,
    });

    recordRefusalStatus(response.status());
    await response.dispose();
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no formulário do perfil:$/u,
  async ({ browser }, name, table: DataTable) => {
    const { page } = await actorFor(browser, name);

    for (const [field, value] of table.raw()) {
      if (field === "campo") continue;

      if (field === "nome") await expect(page.getByLabel("Nome")).toHaveValue(value!, SHOW);
      else if (field === "morada")
        await expect(page.getByLabel("Morada")).toHaveValue(value!, SHOW);
      else if (field === "raio")
        await expect(page.getByLabel("Raio de pesquisa (km)")).toHaveValue(value!, SHOW);
      else throw new Error("Unknown company form field: " + field);
    }
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê a localização fixa «([^»]+)» sem campo editável para a localização$/u,
  async ({ browser }, name, locationLabel) => {
    const { page } = await actorFor(browser, name);
    const locationList = page.locator('dl[aria-label="Localização da instalação"]');

    await expect(locationList.locator("dd")).toHaveText(locationLabel, SHOW);
    await expect(page.locator('input[name*="location"], input[name*="localizacao"]')).toHaveCount(
      0,
    );
  },
);

Then(
  /^ao voltar à descoberta (?:a|o) (\p{L}+) vê no cabeçalho da descoberta:$/u,
  async ({ browser }, name, table: DataTable) => {
    const { page } = await actorFor(browser, name);

    await page.getByRole("link", { name: "Voltar à descoberta" }).click();

    const profile = page.locator('dl[aria-label="Perfil da empresa"]');

    const labels = new Map([
      ["nome", "Nome"],
      ["localização", "Localização"],
      ["raio", "Raio"],
      ["alvará", "Alvará"],
    ]);

    for (const [field, value] of table.raw()) {
      const label = labels.get(field!);

      if (!label) throw new Error("Unknown header field " + field);

      await expect(
        profile.locator(`xpath=.//dt[normalize-space()="${label}"]/following-sibling::dd`),
      ).toHaveText(value!, SHOW);
    }
  },
);

Then(
  /^ao voltar à descoberta (?:a|o) (\p{L}+) vê o concurso «([^»]+)» com o lote (\d+)$/u,
  async ({ browser }, name, titulo, numero) => {
    const { page } = await actorFor(browser, name);

    await page.getByRole("link", { name: "Voltar à descoberta" }).click();

    await showLotes(page, titulo);
    await expect(
      page.locator(`tbody[aria-label="${titulo}"]`).locator("tr[data-lote-id] td:first-child"),
    ).toHaveText([String(numero)], SHOW);
  },
);

Then(/^o raio guardado da empresa continua a ser (\d+) km$/, async ({}, radiusKm) => {
  const { rows } = await database().query<{ radius_km: number }>(
    "SELECT radius_km FROM company LIMIT 1",
  );

  expect(rows[0]?.radius_km).toBe(Number(radiusKm));
});
