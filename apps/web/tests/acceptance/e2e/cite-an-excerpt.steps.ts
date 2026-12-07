import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";
import { concursoId, insertLote } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

/** The Gherkin name of each citable field, as the consulta marks it with data-citable. */
const CAMPO = new Map([
  ["título", "titulo"],
  ["entidade adjudicante", "entidade"],
  ["plataforma", "plataforma"],
  ["descrição das alterações", "descricaoAlteracoes"],
  ["obra", "obra"],
]);

function campoOf(label: string): string {
  const campo = CAMPO.get(label);

  if (campo === undefined) throw new Error(`«${label}» is not a citable field.`);

  return campo;
}

function contextList(page: Page) {
  return page.getByRole("region", { name: "Contexto por enviar" });
}

function citations(page: Page) {
  return contextList(page).locator('li[data-context-item-kind="citation"]');
}

function citeButton(page: Page) {
  return page.getByRole("button", { name: "Citar excerto", exact: true });
}

/** The freguesia name the places catalogue uses, for the short names the scenarios write. */
const FREGUESIA = new Map([["Marrazes e Barosa", "União das freguesias de Marrazes e Barosa"]]);

/** Creates a concurso with its current anúncio, its entidade, its plataforma and its lote 1. */
async function createConcurso(input: {
  titulo: string;
  distrito: string;
  concelho: string;
  freguesia: string;
  anuncio: string;
  entidade: string | undefined;
  plataforma: string | undefined;
}) {
  const id = await concursoId(input.titulo, input.entidade);

  if (input.plataforma !== undefined)
    await database().query("UPDATE concurso SET plataforma = $2 WHERE id = $1", [
      id,
      input.plataforma,
    ]);

  await database().query(
    `INSERT INTO anuncio (id, concurso_id, fonte, identificacao, numero, publication_date,
                          link, alters_anuncio_id, motivo, descricao_alteracoes, is_current)
     VALUES ($1, $2, 'dr', $3, $4, '2026-12-02', null, null, null, null, true)`,
    [randomUUID(), id, `${input.titulo}#${input.anuncio}`, input.anuncio],
  );

  await insertLote(input.titulo, {
    distrito: input.distrito,
    concelho: input.concelho,
    freguesia: FREGUESIA.get(input.freguesia) ?? input.freguesia,
    lote: "1",
    "entidade adjudicante": input.entidade ?? "Município de teste",
  });
}

/** Prepares a citation of the person in the database, as an earlier visit would have left it, then reloads. */
async function seedCitation(page: Page, person: string, campo: string, excerpt: string, note = "") {
  const { rows: users } = await database().query<{ id: string }>(
    'SELECT id FROM "user" WHERE name = $1',
    [person],
  );

  const { rows: companies } = await database().query<{ id: string }>("SELECT id FROM company");

  const { rows: concursos } = await database().query<{ id: string; titulo: string }>(
    "SELECT id, titulo FROM concurso ORDER BY created_at DESC, titulo LIMIT 1",
  );

  const { id: concurso, titulo } = concursos[0]!;

  // A citation names the current anúncio of its concurso. A Given that names no anúncio gets the default one.
  await database().query(
    `INSERT INTO anuncio (id, concurso_id, fonte, identificacao, numero, publication_date,
                          link, alters_anuncio_id, motivo, descricao_alteracoes, is_current)
     SELECT $1, $2, 'dr', $3, '1001/2026', '2026-12-02', null, null, null, null, true
     WHERE NOT EXISTS (SELECT 1 FROM anuncio WHERE concurso_id = $2 AND is_current)`,
    [randomUUID(), concurso, `${titulo}#1001/2026`],
  );

  const { rows: anuncios } = await database().query<{ id: string }>(
    "SELECT id FROM anuncio WHERE concurso_id = $1 AND is_current",
    [concurso],
  );

  await database().query(
    `INSERT INTO context_item (id, company_id, owner_user_id, kind, author, text,
                               concurso_id, anuncio_id, field, excerpt)
     VALUES ($1, $2, $3, 'citation', 'person', $4, $5, $6, $7, $8)`,
    [
      randomUUID(),
      companies[0]!.id,
      users[0]!.id,
      note,
      concurso,
      anuncios[0]!.id,
      campoOf(campo),
      excerpt,
    ],
  );

  await page.reload();
  await expect(contextList(page)).toBeVisible(SHOW);
}

/** Selects the text inside one citable field of the consulta, as a person's drag would. */
async function selectInField(page: Page, field: string, text: string) {
  const selected = await page
    .locator(`[data-citable="${campoOf(field)}"]`)
    .first()
    .evaluate((element, wanted) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);

      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const index = (node.textContent ?? "").indexOf(wanted);

        if (index < 0) continue;

        const range = document.createRange();

        range.setStart(node, index);
        range.setEnd(node, index + wanted.length);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);

        return true;
      }

      return false;
    }, text);

  expect(selected, `The «${field}» field holds «${text}».`).toBe(true);
}

/** Selects from the first text of one citable field to the last text of another. */
async function selectAcross(page: Page, first: string, last: string) {
  await page.evaluate(
    ([firstField, lastField]) => {
      const textNodes = (field: string) => {
        const element = document.querySelector(`[data-citable="${field}"]`);
        const walker = document.createTreeWalker(element ?? document.body, NodeFilter.SHOW_TEXT);
        const nodes: Node[] = [];

        for (let node = walker.nextNode(); node !== null; node = walker.nextNode())
          nodes.push(node);

        return nodes;
      };

      const start = textNodes(firstField).at(0);
      const end = textNodes(lastField).at(-1);

      if (start === undefined || end === undefined || end.textContent === null)
        throw new Error("The consulta shows no text in these fields.");

      const range = document.createRange();

      range.setStart(start, 0);
      range.setEnd(end, end.textContent.length);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    },
    [campoOf(first), campoOf(last)],
  );
}

async function chooseFromCitationMenu(page: Page, option: string) {
  await citations(page).first().getByRole("button", { name: "Opções da citação" }).click();
  await page.getByRole("menuitem", { name: option, exact: true }).click();
}

Given(
  /^que o Prumod tem o concurso «([^»]+)» com o anúncio atual «([^»]+)» e o lote 1 em ([^,]+), ([^,]+), (.+?)(?:, da entidade «([^»]+)»)?(?:, na plataforma «([^»]+)»)?$/,
  async ({}, titulo, anuncio, distrito, concelho, freguesia, entidade, plataforma) => {
    await createConcurso({
      titulo,
      anuncio,
      distrito: distrito!,
      concelho: concelho!,
      freguesia: freguesia!,
      entidade,
      plataforma,
    });
  },
);

Given(
  /^que (?:a|o) (\p{L}+) tem a citação «([^»]+)» do campo «([^»]+)» por enviar$/u,
  async ({ browser }, name, excerpt, campo) => {
    const { page } = await actorFor(browser, name);

    await seedCitation(page, name, campo, excerpt);
  },
);

Given(
  /^que (?:a|o) (\p{L}+) tem a citação «([^»]+)» do campo «([^»]+)» com a nota «([^»]+)» por enviar$/u,
  async ({ browser }, name, excerpt, campo, note) => {
    const { page } = await actorFor(browser, name);

    await seedCitation(page, name, campo, excerpt, note);
  },
);

When(
  /^(?:a|o) (\p{L}+) seleciona o texto «([^»]+)» no campo «([^»]+)» e cita-o com «Citar excerto» e a nota «([^»]*)»$/u,
  async ({ browser }, name, text, campo, note) => {
    const { page } = await actorFor(browser, name);

    await selectInField(page, campo, text);
    await citeButton(page).click();

    const box = page.getByRole("dialog");

    await box.getByRole("textbox", { name: "Nota da citação" }).fill(note);
    await box.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(box).toHaveCount(0, SHOW);
  },
);

When(
  /^(?:a|o) (\p{L}+) seleciona texto que atravessa «([^»]+)» e «([^»]+)»$/u,
  async ({ browser }, name, first, last) => {
    const { page } = await actorFor(browser, name);

    await selectAcross(page, first, last);
  },
);

Then(/^(?:a|o) (\p{L}+) não vê o botão «Citar excerto»$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  // The selection must really cross two fields, or the absence proves nothing.
  const selection = await page.evaluate(() => window.getSelection()?.toString() ?? "");

  expect(selection).not.toBe("");
  await expect(citeButton(page)).toHaveCount(0, SHOW);
});

When(/^(?:a|o) (\p{L}+) escolhe «Apagar» no menu «…» da citação$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await chooseFromCitationMenu(page, "Apagar");
});

Then(/^a citação sai do contexto por enviar$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(citations(page)).toHaveCount(0, SHOW);
});

Then(
  /^o contexto por enviar mostra a citação «([^»]+)» com a nota «([^»]*)» e a origem «([^»]+)»$/,
  async ({ browser }, excerpt, note, origem) => {
    const { page } = await actorFor(browser, "Ana");
    const citation = citations(page).filter({ hasText: excerpt });

    await expect(citation).toHaveCount(1, SHOW);
    await expect(citation).toContainText(note);
    await expect(citation).toContainText(origem);
  },
);

Then(/^o contexto por enviar mostra a citação «([^»]+)»$/, async ({ browser }, excerpt) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(citations(page).filter({ hasText: excerpt })).toHaveCount(1, SHOW);
});
