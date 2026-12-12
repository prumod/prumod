import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import type { DataTable } from "playwright-bdd";
import { isoDate } from "../../support/tables.js";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";
import { closePlaces, openPlaces, tickPlace } from "./support/places.js";
import { concursoId, insertLote } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

const MARRAZES = {
  lote: "1",
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

// The keys the scenarios name, as Playwright presses them.
const keys = new Map([
  ["↓", "ArrowDown"],
  ["↑", "ArrowUp"],
  ["Shift+↓", "Shift+ArrowDown"],
  ["Ctrl+↓", "Control+ArrowDown"],
  ["Espaço", "Space"],
  ["Ctrl+A", "Control+a"],
  ["Escape", "Escape"],
  ["Enter", "Enter"],
]);

// Each person's browser counts the dialogs it was shown, so a step can say that none appeared.
const dialogsShown = new WeakMap<Page, number>();

function watchDialogs(page: Page) {
  if (dialogsShown.has(page)) return;

  dialogsShown.set(page, 0);
  page.on("dialog", (dialog) => {
    dialogsShown.set(page, (dialogsShown.get(page) ?? 0) + 1);
    void dialog.dismiss();
  });
}

function loteName(numero: string, titulo: string) {
  return `Lote ${numero} de «${titulo}»`;
}

function loteRow(page: Page, numero: string, titulo: string) {
  return page.getByRole("row", { name: loteName(numero, titulo), exact: true });
}

function selectionBar(page: Page) {
  return page.getByRole("toolbar", { name: "Seleção de lotes" });
}

/** The names of the selected lote rows, once the table has loaded. */
async function selectedLotes(page: Page) {
  await expect(page.locator("tr[data-lote-id]").first()).toBeVisible(SHOW);

  return page
    .locator('tr[data-lote-id][aria-selected="true"]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label")));
}

async function expectSelected(page: Page, names: readonly string[]) {
  await expect.poll(() => selectedLotes(page), SHOW).toEqual(names);
}

async function clickLote(
  page: Page,
  numero: string,
  titulo: string,
  modifier?: "Control" | "Shift",
) {
  watchDialogs(page);
  // The places popover covers the table's first rows.
  await closePlaces(page);
  await loteRow(page, numero, titulo).click(
    modifier === undefined ? undefined : { modifiers: [modifier] },
  );
}

/** «os de «A», «B» e «C»»: lote 1 of each concurso named, in the table's order. */
function lote1Of(text: string) {
  return [...text.matchAll(/«([^»]+)»/g)].map(([, titulo]) => loteName("1", titulo!));
}

/** Selects the named lotes the way a person does: a click, then Ctrl+click on each other one. */
async function selectLotes(page: Page, lotes: readonly (readonly [string, string])[]) {
  for (const [index, [numero, titulo]] of lotes.entries())
    await clickLote(page, numero, titulo, index === 0 ? undefined : "Control");
}

function lotePairs(text: string) {
  return [...text.matchAll(/«([^»]+)»/g)].map(([, titulo]) => ["1", titulo!] as const);
}

async function insertConcursosAtMarrazes(table: DataTable, publicationDate?: string) {
  for (const row of table.hashes())
    await insertConcursoAtMarrazes(row["concurso"]!, publicationDate);
}

async function insertConcursoAtMarrazes(titulo: string, publicationDate?: string) {
  await insertLote(titulo, { concurso: titulo, ...MARRAZES });

  if (publicationDate !== undefined)
    await database().query("UPDATE concurso SET publication_date = $2 WHERE id = $1", [
      await concursoId(titulo),
      isoDate(publicationDate),
    ]);
}

// Preconditions

// playwright-bdd reads the fixtures from a destructured first argument, so the steps that need
// none name the auto-injected «$testInfo» instead of destructuring an empty object.

Given(
  /^que o Prumod tem o concurso «([^»]+)» com o lote 1 em Leiria, Leiria, Marrazes e Barosa$/,
  async ({ $testInfo: _testInfo }, titulo) => {
    await insertConcursoAtMarrazes(titulo);
  },
);

Given(
  /^que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa, publicados em (\d{2}\/\d{2}\/\d{4}):$/,
  async ({ $testInfo: _testInfo }, date, table: DataTable) => {
    await insertConcursosAtMarrazes(table, date);
  },
);

Given(
  /^que o Prumod tem (\d+) concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa$/,
  async ({ $testInfo: _testInfo }, count) => {
    for (let numero = 1; numero <= Number(count); numero += 1)
      await insertConcursoAtMarrazes(`Concurso ${numero}`);
  },
);

Given(
  /^que o Prumod tem os lotes, publicados em (\d{2}\/\d{2}\/\d{4}):$/,
  async ({ $testInfo: _testInfo }, date, table: DataTable) => {
    for (const row of table.hashes()) {
      await insertLote(row["concurso"]!, row);
      await database().query("UPDATE concurso SET publication_date = $2 WHERE id = $1", [
        await concursoId(row["concurso"]!),
        isoDate(date),
      ]);
    }
  },
);

Given(
  /^(?:a|o) (\p{L}+) clicou no lote (\d+) de «([^»]+)»$/u,
  async ({ browser }, name, numero, titulo) => {
    const { page } = await actorFor(browser, name);

    await clickLote(page, numero, titulo);
  },
);

Given(
  /^o foco está no lote (\d+) de «([^»]+)», que está selecionado$/,
  async ({ browser }, numero, titulo) => {
    const { page } = await actorFor(browser, "Ana");

    await clickLote(page, numero, titulo);
    await expect(loteRow(page, numero, titulo)).toBeFocused(SHOW);
  },
);

Given(
  /^só o lote (\d+) de «([^»]+)» está selecionado e o foco está no lote (\d+) de «([^»]+)»$/,
  async ({ browser }, numero, titulo, focusNumero, focusTitulo) => {
    const { page } = await actorFor(browser, "Ana");

    await clickLote(page, numero, titulo);
    await loteRow(page, focusNumero, focusTitulo).focus();
    await expect(loteRow(page, focusNumero, focusTitulo)).toBeFocused(SHOW);
    await expectSelected(page, [loteName(numero, titulo)]);
  },
);

Given(/^o foco está na tabela de lotes$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");
  const first = page.locator("tr[data-lote-id]").first();

  await first.focus();
  await expect(first).toBeFocused(SHOW);
});

Given(/^(?:a|o) (\p{L}+) viu a barra de seleção com «Abrir» ativo$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await expect(selectionBar(page).getByRole("button", { name: "Abrir" })).toBeEnabled(SHOW);
});

Given(
  /^(?:a|o) (\p{L}+) marcou o concelho de Leiria na seleção de locais$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await openPlaces(page);
    await tickPlace(page, "concelho de Leiria");
  },
);

Given(
  /^o foco está no campo de pedido ao assistente com o texto «([^»]+)»$/,
  async ({ browser }, text) => {
    const { page } = await actorFor(browser, "Ana");
    const field = page.getByRole("textbox", { name: "Mensagem" });

    await field.fill(text);
    await expect(field).toBeFocused(SHOW);
  },
);

Given(
  /^(?:a|o) (\p{L}+) selecionou o lote (\d+) de «([^»]+)» e o lote (\d+) de «([^»]+)»$/u,
  async ({ browser }, name, numero, titulo, otherNumero, otherTitulo) => {
    const { page } = await actorFor(browser, name);

    await selectLotes(page, [
      [numero, titulo],
      [otherNumero, otherTitulo],
    ]);
    await expectSelected(
      page,
      await inTableOrder(page, [loteName(numero, titulo), loteName(otherNumero, otherTitulo)]),
    );
  },
);

Given(/^(?:a|o) (\p{L}+) selecionou os lotes de (.+)$/u, async ({ browser }, name, text) => {
  const { page } = await actorFor(browser, name);

  await selectLotes(page, lotePairs(text));
  await expectSelected(page, await inTableOrder(page, lote1Of(text)));
});

// Actions

When(
  /^(?:a|o) (\p{L}+) clica no lote (\d+) de «([^»]+)»$/u,
  async ({ browser }, name, numero, titulo) => {
    const { page } = await actorFor(browser, name);

    await clickLote(page, numero, titulo);
  },
);

When(
  /^(?:a|o) (\p{L}+) faz (Ctrl|Shift)\+clique no lote (\d+) de «([^»]+)»$/u,
  async ({ browser }, name, modifier, numero, titulo) => {
    const { page } = await actorFor(browser, name);

    await clickLote(page, numero, titulo, modifier === "Ctrl" ? "Control" : "Shift");
  },
);

When(
  /^(?:a|o) (\p{L}+) faz duplo clique no lote (\d+) de «([^»]+)»$/u,
  async ({ browser }, name, numero, titulo) => {
    const { page } = await actorFor(browser, name);

    await loteRow(page, numero, titulo).dblclick();
  },
);

When(
  /^(?:a|o) (\p{L}+) clica no cabeçalho do grupo «([^»]+)»$/u,
  async ({ browser }, name, titulo) => {
    const { page } = await actorFor(browser, name);

    await page
      .locator(`tbody[aria-label="${titulo}"] th`)
      .getByText(titulo, { exact: true })
      .click();
  },
);

When(/^(?:a|o) (\p{L}+) recolh(?:e|eu) o grupo «([^»]+)»$/u, async ({ browser }, name, titulo) => {
  const { page } = await actorFor(browser, name);

  await page.getByRole("button", { name: `Recolher o grupo «${titulo}»` }).click();
  await expect(page.locator(`tbody[aria-label="${titulo}"] tr[data-lote-id]`)).toHaveCount(0);
});

When(
  /^(?:a|o) (\p{L}+) prime (.+?)( no campo de pedido ao assistente)?$/u,
  async ({ browser }, name, key, inAssistantField) => {
    const { page } = await actorFor(browser, name);
    const pressed = keys.get(key);

    if (pressed === undefined) throw new Error("The scenarios do not name the key " + key);

    watchDialogs(page);

    // An optional group that did not match arrives as null.
    if (!inAssistantField) await page.keyboard.press(pressed);
    else await page.getByRole("textbox", { name: "Mensagem" }).press(pressed);
  },
);

When(
  /^(?:a|o) (\p{L}+) clica em «([^»]+)» na barra de seleção$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);

    watchDialogs(page);
    await selectionBar(page).getByRole("button", { name: label, exact: true }).click();
  },
);

// Observations

Then(
  /^os lotes selecionados são o lote (\d+) de «([^»]+)» e o lote (\d+) de «([^»]+)»$/,
  async ({ browser }, numero, titulo, otherNumero, otherTitulo) => {
    const { page } = await actorFor(browser, "Ana");
    const names = [loteName(numero, titulo), loteName(otherNumero, otherTitulo)];

    // Both lotes are expected on screen and selected, in the order the table lists them. The table
    // order is read again on every attempt together with the selection: a row that the table shows
    // a moment later cannot fix the expectation to one lote, as a single earlier read did (CI run
    // 48259962912).
    await expect(async () => {
      const listed = await inTableOrder(page, names);

      expect(listed).toHaveLength(names.length);
      expect(await selectedLotes(page)).toEqual(listed);
    }).toPass(SHOW);
  },
);

Then(/^os lotes selecionados são (?:apenas )?os de (.+)$/, async ({ browser }, text) => {
  const { page } = await actorFor(browser, "Ana");

  await expectSelected(page, await inTableOrder(page, lote1Of(text)));
});

Then(
  /^só o lote (\d+) de «([^»]+)» (?:está|continua) selecionado$/,
  async ({ browser }, numero, titulo) => {
    const { page } = await actorFor(browser, "Ana");

    await expectSelected(page, [loteName(numero, titulo)]);
  },
);

Then(
  /^o lote (\d+) de «([^»]+)» (não )?está selecionado$/,
  async ({ browser }, numero, titulo, not) => {
    const { page } = await actorFor(browser, "Ana");

    await expect(loteRow(page, numero, titulo)).toHaveAttribute(
      "aria-selected",
      not ? "false" : "true",
      SHOW,
    );
  },
);

Then(/^nenhum lote (?:fica|está) selecionado(?: na tabela)?$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expectSelected(page, []);
});

Then(
  /^nenhum lote fica selecionado(?:,| e) (?:a barra desaparece e )?não aparece nenhum pedido de confirmação$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");

    await expectSelected(page, []);
    await expect(selectionBar(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(dialogsShown.get(page) ?? 0).toBe(0);
  },
);

Then(/^todos os (\d+) lotes estão selecionados$/, async ({ browser }, count) => {
  const { page } = await actorFor(browser, "Ana");

  await expect.poll(async () => (await selectedLotes(page)).length, SHOW).toBe(Number(count));
  await expect(page.locator("tr[data-lote-id]")).toHaveCount(Number(count));
});

Then(
  /^a seleção de lotes fica vazia(?: e a barra de seleção desaparece)?$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");

    await expectSelected(page, []);
    await expect(selectionBar(page)).toHaveCount(0);
  },
);

Then(/^o foco está no lote (\d+) de «([^»]+)»$/, async ({ browser }, numero, titulo) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(loteRow(page, numero, titulo)).toBeFocused(SHOW);
});

Then(/^a tabela continua a listar «([^»]+)» e «([^»]+)»$/, async ({ browser }, first, second) => {
  const { page } = await actorFor(browser, "Ana");

  for (const titulo of [first, second])
    await expect(page.locator(`tbody[aria-label="${titulo}"]`)).toBeVisible(SHOW);
});

Then(/^a consulta mostra o concurso «([^»]+)»$/, async ({ browser }, titulo) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.getByRole("region", { name: titulo })).toBeVisible(SHOW);
});

Then(
  /^(?:a|o) (\p{L}+) vê a barra de seleção com «Abrir» desativado, «Comparar» ativo e «Limpar seleção» ativo$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const bar = selectionBar(page);

    await expect(bar.getByRole("button", { name: "Abrir", exact: true })).toBeDisabled(SHOW);
    await expect(bar.getByRole("button", { name: "Comparar", exact: true })).toBeEnabled();
    await expect(bar.getByRole("button", { name: "Limpar seleção", exact: true })).toBeEnabled();
  },
);

Then(/^(?:a|o) (\p{L}+) vê «Comentar» ativo na barra de seleção$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await expect(
    selectionBar(page).getByRole("button", { name: "Comentar", exact: true }),
  ).toBeEnabled(SHOW);
});

Then(/^o concelho de Leiria continua selecionado na seleção de locais$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  // Clicking a lote closes the places popover; the selection stays and shows when it reopens.
  await openPlaces(page);
  await expect(page.getByRole("checkbox", { name: "concelho de Leiria", exact: true })).toBeChecked(
    SHOW,
  );
});

Then(
  /^o texto «([^»]+)» fica selecionado no campo de pedido ao assistente$/,
  async ({ browser }, text) => {
    const { page } = await actorFor(browser, "Ana");
    const field = page.getByRole("textbox", { name: "Mensagem" });

    await expect(field).toBeFocused(SHOW);
    await expect
      .poll(() =>
        field.evaluate((input: HTMLInputElement) =>
          input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0),
        ),
      )
      .toBe(text);
  },
);

/** The given lote names in the order the table lists them. */
async function inTableOrder(page: Page, names: readonly string[]) {
  await expect(page.locator("tr[data-lote-id]").first()).toBeVisible(SHOW);

  const listed = await page
    .locator("tr[data-lote-id]")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label")));

  return listed.flatMap((name) => (name !== null && names.includes(name) ? [name] : []));
}
