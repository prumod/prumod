import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import type { DataTable } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { insertLote } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Given, Then } = createBdd();

Given(
  /^que o Prumod tem os lotes, cada um em Leiria, Leiria, Marrazes e Barosa:$/,
  async ({}, table: DataTable) => {
    for (const row of table.hashes()) {
      await insertLote(row["concurso"]!, {
        ...row,
        distrito: "Leiria",
        concelho: "Leiria",
        freguesia: "União das freguesias de Marrazes e Barosa",
      });
    }
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê nos campos de valor anunciado as sugestões:$/u,
  async ({ browser }, name, table: DataTable) => {
    const { page } = await actorFor(browser, name);
    const expected = table.hashes().map((row) => row["valor"]!);

    await expect(page.getByRole("heading", { name: "Concursos dentro do raio" })).toBeVisible(SHOW);

    const fields = [
      { input: "Valor mínimo em euros", list: "Sugestões de valor mínimo" },
      { input: "Valor máximo em euros", list: "Sugestões de valor máximo" },
    ];

    for (const { input, list } of fields) {
      await page.getByRole("combobox", { name: input }).click();

      const options = page.getByRole("listbox", { name: list }).getByRole("option");

      await expect(options).toHaveText(expected, SHOW);
    }
  },
);

Then(/^(?:a|o) (\p{L}+) vê a mensagem «([^»]+)»$/u, async ({ browser }, name, message) => {
  const { page } = await actorFor(browser, name);

  await expect(page.getByText(message, { exact: true })).toBeVisible(SHOW);
});

Then(
  /^(?:a|o) (\p{L}+) vê «([^»]+)» escolhido no filtro de entidade adjudicante com (\d+) lotes$/u,
  async ({ browser }, name, designacao, lotes) => {
    const { page } = await actorFor(browser, name);
    const group = page.getByRole("group", { name: "Entidade adjudicante" });
    const checkbox = group.getByRole("checkbox", { name: designacao, exact: true });

    await expect(checkbox).toBeChecked(SHOW);

    const countText = `${lotes} ${Number(lotes) === 1 ? "lote" : "lotes"}`;

    await expect(checkbox.locator("xpath=ancestor::label")).toContainText(countText, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê «([^»]+)» escolhido no filtro de entidade adjudicante$/u,
  async ({ browser }, name, designacao) => {
    const { page } = await actorFor(browser, name);
    const group = page.getByRole("group", { name: "Entidade adjudicante" });

    await expect(group.getByRole("checkbox", { name: designacao, exact: true })).toBeChecked(SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no filtro de categoria as opções:$/u,
  async ({ browser }, name, table: DataTable) => {
    const { page } = await actorFor(browser, name);
    const expected = table.hashes().map((row) => row["categoria"]!);

    await expect(page.getByRole("group", { name: "Categoria" }).getByRole("button")).toHaveText(
      expected,
      SHOW,
    );
  },
);

Then(
  /^(?:a|o) (\p{L}+) não vê «([^»]+)» no filtro de categoria$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);

    await expect(
      page
        .getByRole("group", { name: "Categoria" })
        .getByRole("button", { name: label, exact: true }),
    ).toHaveCount(0, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o filtro de valor anunciado entre (.+) e (.+)$/u,
  async ({ browser }, name, minText, maxText) => {
    const { page } = await actorFor(browser, name);

    const normalise = (text: string) => text.replace(/\u00a0/g, " ").trim();

    await expect
      .poll(
        async () =>
          normalise(
            await page.getByRole("combobox", { name: "Valor mínimo em euros" }).inputValue(),
          ),
        SHOW,
      )
      .toBe(normalise(minText));

    await expect
      .poll(
        async () =>
          normalise(
            await page.getByRole("combobox", { name: "Valor máximo em euros" }).inputValue(),
          ),
        SHOW,
      )
      .toBe(normalise(maxText));
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê «([^»]+)» escolhida no filtro de categoria$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);

    await expect(
      page
        .getByRole("group", { name: "Categoria" })
        .getByRole("button", { name: label, exact: true }),
    ).toHaveAttribute("aria-pressed", "true", SHOW);
  },
);
