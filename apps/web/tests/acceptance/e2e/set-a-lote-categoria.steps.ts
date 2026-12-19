import { showLotes } from "./support/groups.js";
import { categorias } from "@prumod/shared/categorias";
import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";
import { concursoId } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

const RESET = "Repor categoria do CPV";

/**
 * The concurso whose lote «o lote 1» names: the one that the Given steps created last, by the
 * step that #275's browser steps share («que o Prumod tem o concurso … com o lote 1 em …»).
 */
async function currentConcurso(): Promise<string> {
  const { rows } = await database().query<{ titulo: string }>(
    "SELECT titulo FROM concurso ORDER BY created_at DESC, titulo LIMIT 1",
  );

  const [row] = rows;

  if (row === undefined) throw new Error("The scenario has no concurso yet.");

  return row.titulo;
}

/** «1.ª Edifícios e património construído» → its annex I id; «Por classificar» → null. */
function categoriaIdOf(label: string): string | null {
  if (label === "Por classificar") return null;

  const found = categorias.find((categoria) => `${categoria.id}.ª ${categoria.name}` === label);

  if (found === undefined) throw new Error("The browser steps do not know the categoria " + label);

  return found.id;
}

/** The name that the page shows for a categoria, without its ordinal. */
function nameOf(label: string): string {
  const id = categoriaIdOf(label);

  return id === null ? label : (categorias.find((categoria) => categoria.id === id)?.name ?? label);
}

function originOf(origin: string): string {
  if (origin !== "manual" && origin !== "CPV") throw new Error("Unknown origin: " + origin);

  return origin;
}

/** The row of a lote: the one with the button that edits its categoria. */
function loteRow(scope: Locator, page: Page, numero: number | string) {
  return scope.getByRole("row").filter({
    has: page.getByRole("button", { name: editorButton(numero) }),
  });
}

function editorButton(numero: number | string) {
  return `Alterar a categoria do lote ${numero}`;
}

/** The lote's row in the table, inside its concurso's group. */
function categoriaInTable(page: Page, titulo: string, numero: number | string) {
  return loteRow(page.getByRole("rowgroup", { name: titulo }), page, numero);
}

/** The lote's row in the consulta of its concurso. */
function categoriaInConsulta(page: Page, titulo: string, numero: number | string) {
  return loteRow(page.getByRole("region", { name: titulo }), page, numero);
}

/** The lote's row wherever the page shows it. */
function loteAnywhere(page: Page, numero: number | string) {
  return loteRow(page.locator("body"), page, numero);
}

async function expectCategoria(
  cell: ReturnType<typeof categoriaInTable>,
  label: string,
  origin: string,
) {
  await expect(cell).toContainText(nameOf(label), SHOW);
  await expect(cell.getByText(originOf(origin), { exact: true })).toBeVisible(SHOW);
}

// Preconditions

// playwright-bdd reads the fixtures from a destructured first argument, so the steps that need
// none name the auto-injected «$testInfo» instead of destructuring an empty object.
Given(
  /^que a categoria do CPV do lote (\d+) é «([^»]+)»$/,
  async ({ $testInfo: _testInfo }, numero, label) => {
    await database().query(
      `UPDATE lote SET categoria_cpv = $3
      WHERE numero = $2 AND concurso_id = (SELECT id FROM concurso WHERE titulo = $1)`,
      [await currentConcurso(), Number(numero), categoriaIdOf(label)],
    );
  },
);

Given(
  /^que a empresa definiu a categoria do lote (\d+) como «([^»]+)»$/,
  async ({ browser }, numero, label) => {
    await database().query(
      `INSERT INTO lote_categoria_manual (company_id, lote_id, categoria, set_by_actor)
     VALUES ((SELECT id FROM company LIMIT 1),
             (SELECT id FROM lote WHERE numero = $2 AND concurso_id = $1), $3, 'person')`,
      [await concursoId(await currentConcurso()), Number(numero), categoriaIdOf(label)],
    );

    // The page was opened before the company's choice existed: it shows the choice after a reload.
    const { page } = await actorFor(browser, "Ana");

    await page.reload();
    await showLotes(page, await currentConcurso());
    await expect(page.getByRole("heading", { name: "Concursos dentro do raio" })).toBeVisible(SHOW);
  },
);

// The page still shows the manual categoria: only the database changes, and the page is not reloaded.
Given(
  /^que outra pessoa da empresa repôs entretanto a categoria do CPV do lote (\d+)$/,
  async ({ $testInfo: _testInfo }, numero) => {
    await database().query(
      `DELETE FROM lote_categoria_manual
      WHERE lote_id = (SELECT id FROM lote WHERE numero = $2 AND concurso_id = $1)`,
      [await concursoId(await currentConcurso()), Number(numero)],
    );
  },
);

// Actions

When(/^(?:a|o) (\p{L}+) abre o concurso «([^»]+)»$/u, async ({ browser }, name, titulo) => {
  const { page } = await actorFor(browser, name);

  await page.getByRole("button", { name: `Consultar o concurso «${titulo}»` }).click();
  await expect(page.getByRole("region", { name: titulo })).toBeVisible(SHOW);
});

When(
  /^(?:a|o) (\p{L}+) abre o editor da categoria do lote (\d+) de «([^»]+)»$/u,
  async ({ browser }, name, numero, titulo) => {
    const { page } = await actorFor(browser, name);

    await showLotes(page, titulo);
    await categoriaInTable(page, titulo, numero)
      .getByRole("button", { name: editorButton(numero) })
      .click();
  },
);

When(
  /^(?:a|o) (\p{L}+) define a categoria do lote (\d+) de «([^»]+)» como «([^»]+)»$/u,
  async ({ browser }, name, numero, titulo, label) => {
    const { page } = await actorFor(browser, name);
    await showLotes(page, titulo);
    const cell = categoriaInTable(page, titulo, numero);
    const option = cell.getByRole("button", { name: label, exact: true });

    // The editor is open when the person opened it before; otherwise this opens it.
    if (!(await option.isVisible()))
      await cell.getByRole("button", { name: editorButton(numero) }).click();

    await option.click();
  },
);

// The native dialogs that the page opened while the reset ran, such as a confirm().
const nativeDialogs: string[] = [];

When(
  /^(?:a|o) (\p{L}+) carrega em «Repor categoria do CPV» na categoria do lote (\d+)$/u,
  async ({ browser }, name, numero) => {
    const { page } = await actorFor(browser, name);

    nativeDialogs.length = 0;
    page.once("dialog", (dialog) => {
      nativeDialogs.push(dialog.message());
      void dialog.dismiss();
    });

    await loteAnywhere(page, numero).getByRole("button", { name: RESET, exact: true }).click();
  },
);

// Observations

Then(
  /^o editor oferece as (\d+) categorias do anexo I e nenhuma subcategoria$/,
  async ({ browser }, count) => {
    const { page } = await actorFor(browser, "Ana");
    const options = page.getByRole("list", { name: /^Categorias do anexo I/ }).getByRole("button");

    // Only the annex I categorias: «1.ª …» to «5.ª …», never a subcategoria such as «1.1».
    await expect(options).toHaveCount(Number(count), SHOW);
    await expect(options).toHaveText(
      categorias.map((categoria) => `${categoria.id}.ª ${categoria.name}`),
      SHOW,
    );
  },
);

Then(
  /^o lote (\d+) de «([^»]+)» mostra a categoria «([^»]+)» com origem «([^»]+)»$/,
  async ({ browser }, numero, titulo, label, origin) => {
    const { page } = await actorFor(browser, "Ana");

    await expectCategoria(categoriaInTable(page, titulo, numero), label, origin);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o botão «Repor categoria do CPV» na categoria do lote (\d+)$/u,
  async ({ browser }, name, numero) => {
    const { page } = await actorFor(browser, name);

    await expect(
      loteAnywhere(page, numero).getByRole("button", { name: RESET, exact: true }),
    ).toBeVisible(SHOW);
  },
);

Then(/^não aparece nenhum pedido de confirmação$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  expect(nativeDialogs).toEqual([]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

Then(
  /^(?:a|o) (\p{L}+) não vê o botão «Repor categoria do CPV» no lote (\d+)$/u,
  async ({ browser }, name, numero) => {
    const { page } = await actorFor(browser, name);

    // The lote is on the page, so the missing button is not a missing page.
    await expect(loteAnywhere(page, numero).first()).toBeVisible(SHOW);
    await expect(
      loteAnywhere(page, numero).getByRole("button", { name: RESET, exact: true }),
    ).toHaveCount(0, SHOW);
  },
);

Then(
  /^a tabela lista o lote (\d+) do concurso «([^»]+)» com a categoria «([^»]+)»$/,
  async ({ browser }, numero, titulo, label) => {
    const { page } = await actorFor(browser, "Ana");

    await expect(categoriaInTable(page, titulo, numero)).toContainText(nameOf(label), SHOW);
  },
);

Then(/^a tabela lista o lote (\d+) do concurso «([^»]+)»$/, async ({ browser }, numero, titulo) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(categoriaInTable(page, titulo, numero)).toBeVisible(SHOW);
});

Then(
  /^a linha do lote (\d+) do concurso «([^»]+)» mostra a categoria «([^»]+)» com origem «([^»]+)»$/,
  async ({ browser }, numero, titulo, label, origin) => {
    const { page } = await actorFor(browser, "Ana");

    await expectCategoria(categoriaInConsulta(page, titulo, numero), label, origin);
  },
);
