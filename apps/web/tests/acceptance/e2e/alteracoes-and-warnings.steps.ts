import { showLotes } from "./support/groups.js";
import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import type { DataTable } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";
import { concursoId, insertLote } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Given, Then } = createBdd();

let seeded = "";

function isoDate(portuguese: string) {
  const [day, month, year] = portuguese.split("/");

  return `${year}-${month}-${day}`;
}

function consultaOf(page: Page) {
  return page.getByRole("region", { name: seeded });
}

function byDate(one: string, other: string) {
  return isoDate(one).localeCompare(isoDate(other));
}

function quoted(text: string) {
  return [...text.matchAll(/«([^»]+)»/g)].map((match) => match[1]!);
}

Given(
  /^que o Prumod tem o concurso «([^»]+)» com o lote 1 em Leiria, Leiria, Marrazes e Barosa e os anúncios:$/,
  async ({}, titulo: string, table: DataTable) => {
    seeded = titulo;

    const id = await concursoId(titulo);

    await insertLote(titulo, {
      lote: "1",
      distrito: "Leiria",
      concelho: "Leiria",
      freguesia: "União das freguesias de Marrazes e Barosa",
    });

    const rows = table.hashes();
    const ids = rows.map(() => randomUUID());
    const first = rows.find((row) => row["tipo"] === "Anúncio");

    const head = rows.findLastIndex((row) => row["tipo"] === "Alteração");

    await database().query(
      "UPDATE concurso SET alterado = true, publication_date = $2 WHERE id = $1",
      [id, isoDate(rows.map((row) => row["data de publicação"]!).toSorted(byDate)[0]!)],
    );

    for (const [index, row] of rows.entries()) {
      const isOriginal = row["tipo"] === "Anúncio";
      const link = row["ligação"] === "sem ligação" ? null : row["ligação"]!;

      await database().query(
        `INSERT INTO anuncio (id, concurso_id, fonte, identificacao, numero, publication_date, link,
                              collected_at, alters_anuncio_id, motivo, descricao_alteracoes, is_current)
         VALUES ($1, $2, 'dr', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          ids[index],
          id,
          "4199" + row["número"]!.split("/")[0]!.padStart(5, "0"),
          row["número"],
          isoDate(row["data de publicação"]!),
          link,
          link === null ? null : new Date(isoDate(row["data de publicação"]!) + "T10:00:00Z"),
          isOriginal ? null : ids[rows.indexOf(first!)],
          isOriginal || row["motivo"] === "" ? null : row["motivo"],
          isOriginal || row["descrição das alterações"] === ""
            ? null
            : row["descrição das alterações"],
          index === head,
        ],
      );
    }
  },
);

Given(
  /^que o Prumod tem o concurso «([^»]+)» com prazo de entrega não indicado, marca «Lotes alterados no anúncio», e o lote 1 com o local «Vários locais» e valor anunciado não indicado$/,
  async ({}, titulo: string) => {
    seeded = titulo;

    const id = await concursoId(titulo);

    await database().query(
      "UPDATE concurso SET deadline = NULL, lotes_alterados = true WHERE id = $1",
      [id],
    );
    await database().query(
      `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, distrito_code,
                         concelho_code, freguesia_code, local_anuncio, latitude, longitude,
                         point_approximate, valor_cents, categoria_cpv)
       VALUES ($1, $2, 1, $3, 'variosLocais', NULL, NULL, NULL, NULL, '[]', NULL, NULL, false,
               NULL, '1')`,
      [randomUUID(), id, titulo + " (lote 1)"],
    );

    await database().query(
      `INSERT INTO anuncio (id, concurso_id, fonte, identificacao, numero, publication_date, link,
                            collected_at, is_current)
       VALUES ($1, $2, 'dr', '419901001', '1001/2026', '2026-12-02',
               'https://diariodarepublica.pt/dr/detalhe/1001-2026', '2026-12-02T10:00:00Z', true)`,
      [randomUUID(), id],
    );
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê a marca «Alterado» na linha do concurso na tabela$/u,
  async ({ browser }, name: string) => {
    const { page } = await actorFor(browser, name);

    await expect(page.locator("th[scope=rowgroup]", { hasText: seeded })).toContainText(
      "Alterado",
      SHOW,
    );
  },
);

Then(/^(?:a|o) (\p{L}+) vê na consulta a marca «Alterado»$/u, async ({ browser }, name: string) => {
  const { page } = await actorFor(browser, name);

  await expect(consultaOf(page).getByText("Alterado", { exact: true })).toBeVisible(SHOW);
});

Then(
  /^(?:a|o) (\p{L}+) vê na consulta os anúncios 1001\/2026 \(sem ligação\) e 2002\/2026 \(com motivo «([^»]+)», descrição «([^»]+)» e ligação\), por esta ordem$/u,
  async ({ browser }, name: string, motivo: string, descricao: string) => {
    const { page } = await actorFor(browser, name);
    const region = consultaOf(page);
    const steps = region.getByRole("list", { name: "Cronologia" }).getByRole("listitem");

    await expect(steps).toHaveCount(4, SHOW);
    await expect(steps.nth(0)).toContainText("Publicação", SHOW);
    await expect(steps.nth(0)).toContainText("25/11/2026", SHOW);
    await expect(steps.nth(0)).toContainText("1001/2026", SHOW);
    await expect(steps.nth(0)).toContainText("sem ligação", SHOW);

    await expect(steps.nth(1)).toContainText("Alteração", SHOW);
    await expect(steps.nth(1)).toContainText("02/12/2026", SHOW);
    await expect(steps.nth(1)).toContainText(motivo, SHOW);
    await expect(
      steps.nth(1).getByRole("link", { name: "Abrir anúncio 2002/2026" }),
    ).toHaveAttribute("href", "https://diariodarepublica.pt/dr/detalhe/2002-2026", SHOW);

    await expect(steps.nth(2)).toContainText("Entrega das propostas", SHOW);
    await expect(steps.nth(3)).toContainText("Execução", SHOW);

    await expect(region.locator('[data-citable="descricaoAlteracoes"]')).toHaveCount(0, SHOW);
    await region.getByRole("button", { name: /O que foi alterado/ }).click();
    await expect(region.locator('[data-citable="descricaoAlteracoes"]')).toHaveText(
      descricao,
      SHOW,
    );
  },
);

async function expectValorAndAvisos(
  cellRole: "cell" | "gridcell",
  row: ReturnType<Page["getByRole"]>,
  valor: string,
  avisos: string[],
) {
  await expect(row.getByRole(cellRole).nth(3)).toHaveText(valor, SHOW);

  const cell = row.getByRole(cellRole).nth(1);

  for (const aviso of avisos) await expect(cell).toContainText("⚠ " + aviso, SHOW);

  const text = (await cell.innerText()).replaceAll(/\s+/g, " ");
  const positions = avisos.map((aviso) => text.indexOf("⚠ " + aviso));

  expect(positions).toEqual([...positions].sort((one, other) => one - other));
}

Then(
  /^(?:a|o) (\p{L}+) vê na linha do lote na tabela o valor «([^»]+)» e os avisos ⚠ (.+)$/u,
  async ({ browser }, name: string, valor: string, avisos: string) => {
    const { page } = await actorFor(browser, name);

    await showLotes(page, seeded);
    await expectValorAndAvisos(
      "gridcell",
      page.getByRole("row", { name: `Lote 1 de «${seeded}»` }),
      valor,
      quoted(avisos),
    );
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê na consulta o valor «([^»]+)» e os avisos ⚠ (.+)$/u,
  async ({ browser }, name: string, valor: string, avisos: string) => {
    const { page } = await actorFor(browser, name);
    const region = consultaOf(page);
    const valorFact = region.locator("dt", { hasText: /^Valor$/ }).locator("+ dd");
    const avisosFact = region.locator("dt", { hasText: /^Avisos$/ }).locator("+ dd");
    const wanted = quoted(avisos);

    await expect(valorFact).toHaveText(valor, SHOW);

    for (const aviso of wanted) await expect(avisosFact).toContainText("⚠ " + aviso, SHOW);

    const text = (await avisosFact.innerText()).replaceAll(/\s+/g, " ");
    const positions = wanted.map((aviso) => text.indexOf("⚠ " + aviso));

    expect(positions).toEqual([...positions].sort((one, other) => one - other));
  },
);
