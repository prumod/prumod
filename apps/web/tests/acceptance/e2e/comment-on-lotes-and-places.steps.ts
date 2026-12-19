import { showLotes } from "./support/groups.js";
import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";
import { concelhoRow, openPlaces } from "./support/places.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

function loteName(numero: string, titulo: string) {
  return `Lote ${numero} de «${titulo}»`;
}

function loteRow(page: Page, numero: string, titulo: string) {
  return page.getByRole("row", { name: loteName(numero, titulo), exact: true });
}

function commentBox(page: Page) {
  return page.getByRole("dialog");
}

function confirmation(page: Page) {
  return page.getByRole("alertdialog");
}

function contextList(page: Page) {
  return page.getByRole("region", { name: "Contexto por enviar" });
}

function commentItems(page: Page) {
  return contextList(page).locator("li[data-context-item-id]");
}

/** The lotes the scenario names, as `[numero, titulo]`, in the order the sentence gives them. */
function lotesNamed(text: string) {
  return [...text.matchAll(/lote (\d+) de «([^»]+)»/g)].map(
    ([, numero, titulo]) => [numero!, titulo!] as const,
  );
}

async function selectLotes(page: Page, lotes: readonly (readonly [string, string])[]) {
  for (const [, titulo] of lotes) await showLotes(page, titulo);

  for (const [index, [numero, titulo]] of lotes.entries())
    await loteRow(page, numero, titulo).click(index === 0 ? undefined : { modifiers: ["Control"] });
}

async function openCommentBoxOnSelection(page: Page) {
  await page
    .getByRole("toolbar", { name: "Seleção de lotes" })
    .getByRole("button", { name: "Comentar", exact: true })
    .click();
}

/**
 * Presses the key until the focus is on the control or inside it, as a person who uses only the
 * keyboard does: Tab or Shift+Tab between tab stops, an arrow inside a toolbar.
 */
async function pressUntilFocused(
  page: Page,
  control: Locator,
  key: "Tab" | "Shift+Tab" | "ArrowRight",
) {
  for (let presses = 0; presses < 80; presses += 1) {
    if (await control.evaluate((element) => element.contains(document.activeElement))) return;

    await page.keyboard.press(key);
  }

  throw new Error(`${key} never reached the control.`);
}

async function saveComment(page: Page, text: string) {
  await commentBox(page).getByRole("textbox", { name: "Texto do comentário" }).fill(text);
  await commentBox(page).getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(commentBox(page)).toHaveCount(0, SHOW);
}

/**
 * Prepares a person's comment in the database, as an earlier visit would have left it, then loads
 * the page again so that it shows what is stored.
 */
async function seedComment(
  page: Page,
  person: string,
  text: string,
  lotes: readonly (readonly [string, string])[],
) {
  const { rows: users } = await database().query<{ id: string }>(
    'SELECT id FROM "user" WHERE name = $1',
    [person],
  );

  const { rows: companies } = await database().query<{ id: string }>("SELECT id FROM company");
  const itemId = randomUUID();

  await database().query(
    `INSERT INTO context_item (id, company_id, owner_user_id, kind, author, text)
     VALUES ($1, $2, $3, 'comment', 'person', $4)`,
    [itemId, companies[0]!.id, users[0]!.id, text],
  );

  for (const [numero, titulo] of lotes) {
    await database().query(
      `INSERT INTO context_item_target (item_id, lote_id)
       SELECT $1, lote.id FROM lote JOIN concurso ON concurso.id = lote.concurso_id
       WHERE concurso.titulo = $2 AND lote.numero = $3`,
      [itemId, titulo, Number(numero)],
    );
  }

  await page.reload();
  await expect(contextList(page)).toBeVisible(SHOW);
}

// Preconditions

Given(
  /^(?:a|o) (\p{L}+) abriu a caixa do comentário sobre (o lote .+)$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await selectLotes(page, lotesNamed(text));
    await openCommentBoxOnSelection(page);
    await expect(commentBox(page)).toBeVisible(SHOW);
  },
);

Given(
  /^que (?:a|o) (\p{L}+) tem o comentário «([^»]+)» sobre (o lote .+)$/u,
  async ({ browser }, name, text, lotes) => {
    const { page } = await actorFor(browser, name);

    await seedComment(page, name, text, lotesNamed(lotes));
  },
);

Given(
  /^que (?:a|o) (\p{L}+) guardou uma citação sem texto sobre (o lote .+)$/u,
  async ({ browser }, name, lotes) => {
    const { page } = await actorFor(browser, name);

    await seedComment(page, name, "", lotesNamed(lotes));
  },
);

// Actions

When(
  /^(?:a|o) (\p{L}+) escreve «([^»]+)» e clica em «Guardar»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await saveComment(page, text);
  },
);

When(
  /^(?:a|o) (\p{L}+) clica em «Comentar» na barra da seleção de locais e guarda o comentário «([^»]+)»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await page
      .getByRole("toolbar", { name: "Seleção de locais" })
      .getByRole("button", { name: "Comentar", exact: true })
      .click();
    await saveComment(page, text);
  },
);

async function chooseFromMenu(page: Page, option: string) {
  // A comment without text is listed as a citação, so its menu carries that name.
  await commentItems(page)
    .first()
    .getByRole("button", { name: /^Opções d[oa] (comentário|citação)$/ })
    .click();
  await page.getByRole("menuitem", { name: option, exact: true }).click();
}

When(
  /^(?:a|o) (\p{L}+) escolhe «(Apagar|Editar)» no menu «…» do comentário$/u,
  async ({ browser }, name, option) => {
    const { page } = await actorFor(browser, name);

    await chooseFromMenu(page, option);
  },
);

When(
  /^(?:a|o) (\p{L}+) escolhe «Apagar» no menu «…» do comentário e clica em «Apagar» na confirmação$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await chooseFromMenu(page, "Apagar");
    await confirmation(page).getByRole("button", { name: "Apagar", exact: true }).click();
  },
);

When(
  /^(?:a|o) (\p{L}+) escolhe «Editar» no menu «…» do comentário, escreve «([^»]+)» e clica em «Guardar»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await chooseFromMenu(page, "Editar");
    await saveComment(page, text);
  },
);

When(
  /^(?:a|o) (\p{L}+) clica em «Limpar tudo» no contexto por enviar$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await contextList(page).getByRole("button", { name: "Limpar tudo", exact: true }).click();
  },
);

When(
  /^(?:a|o) (\p{L}+) clica em «Limpar tudo» no contexto por enviar e clica em «Limpar tudo» na confirmação$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await contextList(page).getByRole("button", { name: "Limpar tudo", exact: true }).click();
    await confirmation(page).getByRole("button", { name: "Limpar tudo", exact: true }).click();
  },
);

When(/^(?:a|o) (\p{L}+) clica em «Cancelar»$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await confirmation(page).getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(confirmation(page)).toHaveCount(0, SHOW);
});

// Observations

Then(
  /^(?:a|o) (\p{L}+) vê a caixa do comentário com um campo de texto, «Cancelar» e «Guardar»$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const box = commentBox(page);

    await expect(box.getByRole("textbox", { name: "Texto do comentário" })).toBeVisible(SHOW);
    await expect(box.getByRole("button", { name: "Cancelar", exact: true })).toBeVisible();
    await expect(box.getByRole("button", { name: "Guardar", exact: true })).toBeVisible();
  },
);

Then(/^a caixa do comentário refere os dois lotes selecionados$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(commentBox(page)).toContainText(
    `${loteName("1", "Escola Básica de Marrazes")}, ${loteName("1", "Pavilhão Desportivo")}`,
    SHOW,
  );
});

Then(
  /^o contexto por enviar mostra o comentário com o texto «([^»]+)»$/,
  async ({ browser }, text) => {
    const { page } = await actorFor(browser, "Ana");

    await expect(commentItems(page).filter({ hasText: text })).toHaveCount(1, SHOW);
  },
);

Then(/^o contexto por enviar mantém o comentário «([^»]+)»$/, async ({ browser }, text) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(commentItems(page).filter({ hasText: text })).toHaveCount(1, SHOW);
});

Then(
  /^o contexto por enviar não tem (?:nenhum comentário|nenhuma citação)$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");

    await expect(commentItems(page)).toHaveCount(0, SHOW);
  },
);

When(
  /^(?:a|o) (\p{L}+), só com o teclado, seleciona o lote (\d+) de «([^»]+)», abre «Comentar», escreve «([^»]+)» e guarda$/u,
  async ({ browser }, name, numero, titulo, text) => {
    const { page } = await actorFor(browser, name);
    const row = loteRow(page, numero, titulo);

    await expect(row).toBeFocused(SHOW);
    await page.keyboard.press("Space");
    await expect(row).toHaveAttribute("aria-selected", "true", SHOW);

    const toolbar = page.getByRole("toolbar", { name: "Seleção de lotes" });

    await pressUntilFocused(page, toolbar, "Shift+Tab");
    await pressUntilFocused(
      page,
      toolbar.getByRole("button", { name: "Comentar", exact: true }),
      "ArrowRight",
    );

    await page.keyboard.press("Enter");
    await expect(commentBox(page)).toBeVisible(SHOW);
    await pressUntilFocused(
      page,
      commentBox(page).getByRole("textbox", { name: "Texto do comentário" }),
      "Tab",
    );
    await page.keyboard.type(text);
    await pressUntilFocused(
      page,
      commentBox(page).getByRole("button", { name: "Guardar", exact: true }),
      "Tab",
    );
    await page.keyboard.press("Enter");
    await expect(commentBox(page)).toHaveCount(0, SHOW);
  },
);

Then(/^o comentário continua no contexto por enviar$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(commentItems(page)).toHaveCount(1, SHOW);
});

Then(
  /^o lote (\d+) de «([^»]+)» (?:e o lote (\d+) de «([^»]+)» )?(mostram?|não mostra) a marca de comentado$/,
  async ({ browser }, numero, titulo, otherNumero, otherTitulo, shows) => {
    const { page } = await actorFor(browser, "Ana");

    const lotes = [[numero, titulo], ...(otherNumero ? [[otherNumero, otherTitulo]] : [])];

    for (const [each, eachTitulo] of lotes) {
      await showLotes(page, eachTitulo!);
      const row = loteRow(page, each!, eachTitulo!);

      // The row must be listed: a missing row has no mark either.
      await expect(row).toBeVisible(SHOW);
      await expect(row.getByRole("img", { name: "Comentado" })).toHaveCount(
        shows === "não mostra" ? 0 : 1,
        SHOW,
      );
    }
  },
);

Then(/^a árvore de locais marca o concelho de Leiria como comentado$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  // The places popover closes when the person works outside it, as in the comment box.
  await openPlaces(page);
  await expect(concelhoRow(page, "Leiria").getByRole("img", { name: "Comentado" })).toBeVisible(
    SHOW,
  );
});

Then(
  /^(?:a|o) (\p{L}+) vê «Tem a certeza\?» com (?:a mensagem «([^»]+)» e )?os botões «([^»]+)» e «([^»]+)»$/u,
  async ({ browser }, name, message, cancel, confirm) => {
    const { page } = await actorFor(browser, name);
    const dialog = confirmation(page);

    await expect(dialog.getByRole("heading", { name: "Tem a certeza?" })).toBeVisible(SHOW);

    if (message) await expect(dialog).toContainText(message);

    await expect(dialog.getByRole("button", { name: cancel, exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: confirm, exact: true })).toBeVisible();
  },
);
