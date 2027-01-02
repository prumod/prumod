import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import type { DataTable } from "playwright-bdd";
import type { Page } from "@playwright/test";
import { isoDate } from "../../support/tables.js";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";
import { applyPlaces } from "./support/places.js";
import { concursoId, insertLote } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

const estados = ["Aberto", "Prazo terminado", "Intenção de cancelamento"];

const dateFields = new Map([
  ["publicação de", "Publicação de"],
  ["publicação até", "Publicação até"],
  ["prazo de entrega de", "Prazo de entrega de"],
  ["prazo de entrega até", "Prazo de entrega até"],
]);

async function discoveryIsShown(page: Page) {
  await expect(page.getByRole("heading", { name: "Concursos dentro do raio" })).toBeVisible(SHOW);

  if (new URL(page.url()).searchParams.has("consultaId")) {
    await expect(page.getByRole("button", { name: "← Voltar à lista" })).toBeVisible(SHOW);
    await expect(page.locator("section[data-concurso-id]")).toBeVisible(SHOW);
    await expect(page.locator("tbody[aria-label]")).toHaveCount(0, SHOW);
    await expect(page.getByRole("status").filter({ hasText: /lotes?$/ })).toHaveCount(0, SHOW);

    return;
  }

  await expect(page.getByRole("status").filter({ hasText: /lotes?$/ })).toBeVisible(SHOW);
}

Given(/^que o Prumod tem os concursos:$/, async ({}, table: DataTable) => {
  for (const row of table.hashes()) {
    await insertLote(row["concurso"]!, { ...row, lote: "1" });

    if (row["data de publicação"] !== undefined) {
      await database().query("UPDATE concurso SET publication_date = $2 WHERE id = $1", [
        await concursoId(row["concurso"]!, row["entidade adjudicante"]),
        isoDate(row["data de publicação"]),
      ]);
    }
  }
});

Given(/^(?:a|o) (\p{L}+) abriu a descoberta$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.goto("/");
  await discoveryIsShown(page);
});

Given(/^(?:a|o) (\p{L}+) abriu a política de privacidade$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.goto("/privacy");
});

async function filterBy(page: Page, table: DataTable) {
  for (const row of table.hashes()) {
    const filter = row["filtro"]!;
    const value = row["valor"]!;

    if (filter === "distância") {
      await page.getByRole("slider", { name: /Distância até/ }).fill(value.replace(" km", ""));
    } else if (filter === "locais") {
      await applyPlaces(page, value.split(", "));
    } else if (filter === "estado") {
      const wanted = value === "nenhum" ? [] : value.split(", ");

      for (const estado of estados)
        await page.getByRole("checkbox", { name: estado }).setChecked(wanted.includes(estado));
    } else if (filter === "valor mínimo") {
      await page
        .getByRole("combobox", { name: "Valor mínimo em euros" })
        .fill(value === "sem limite" ? "" : value);
    } else if (filter === "valor máximo") {
      await page
        .getByRole("combobox", { name: "Valor máximo em euros" })
        .fill(value === "sem limite" ? "" : value);
    } else if (filter === "entidade adjudicante") {
      const wanted = value === "nenhuma" ? [] : value.split(", ");
      const group = page.getByRole("group", { name: "Entidade adjudicante" });

      for (const name of wanted) {
        await group.getByRole("checkbox", { name, exact: true }).setChecked(true);
      }
    } else if (filter === "categoria") {
      const wanted = value === "nenhuma" ? [] : value.split(", ");
      const group = page.getByRole("group", { name: "Categoria" });

      for (const name of wanted) {
        const button = group.getByRole("button", { name, exact: true });

        if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
      }
    } else {
      const label = dateFields.get(filter);

      if (label === undefined) throw new Error("Unknown filter " + filter);

      await page.getByLabel(label).fill(value === "sem limite" ? "" : isoDate(value));
    }
  }
}

Given(/^(?:a|o) (\p{L}+) filtrou os lotes por:$/u, async ({ browser }, name, table: DataTable) => {
  const { page } = await actorFor(browser, name);

  await filterBy(page, table);
});

Given(
  /^(?:a|o) (\p{L}+) (?:ordena|ordenou) a descoberta por (prazo de entrega|data de publicação)$/u,
  async ({ browser }, name, sort) => {
    const { page } = await actorFor(browser, name);

    await page.getByLabel("Ordenar por").selectOption({
      label: sort === "prazo de entrega" ? "Prazo de entrega" : "Data de publicação",
    });
  },
);

When(/^(?:a|o) (\p{L}+) filtra os lotes por:$/u, async ({ browser }, name, table: DataTable) => {
  const { page } = await actorFor(browser, name);

  await filterBy(page, table);
});

When(/^(?:a|o) (\p{L}+) limpa os filtros$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.getByRole("button", { name: "Limpar filtros" }).click();
});

When(/^(?:a|o) (\p{L}+) recarrega a página$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.reload();
  await discoveryIsShown(page);
});

When(/^(?:a|o) (\p{L}+) volta atrás no navegador$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page.goBack();
});

When(
  /^(?:a|o) (\p{L}+) abre a descoberta por um endereço com a distância «abc» e a ordem por prazo de entrega$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await page.goto("/?distanceKm=abc&sort=deadline");
    await discoveryIsShown(page);
  },
);

async function expectDistance(
  browser: Parameters<typeof actorFor>[0],
  name: string,
  value: number,
  range?: { min: number; max: number },
) {
  const { page } = await actorFor(browser, name);
  const slider = page.getByRole("slider", { name: /Distância até/ });

  await expect(slider).toHaveValue(String(value), SHOW);

  if (range === undefined) return;

  await expect(slider).toHaveAttribute("min", String(range.min));
  await expect(slider).toHaveAttribute("max", String(range.max));
}

Then(
  /^(?:a|o) (\p{L}+) vê o filtro de distância em (\d+) km, entre (\d+) km e (\d+) km$/u,
  async ({ browser }, name, value, min, max) => {
    await expectDistance(browser, name, value, { min, max });
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o filtro de distância em (\d+) km$/u,
  async ({ browser }, name, value) => {
    await expectDistance(browser, name, value);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê as datas de publicação e de prazo de entrega por preencher$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    for (const label of dateFields.values())
      await expect(page.getByLabel(label)).toHaveValue("", SHOW);
  },
);

Then(/^(?:a|o) (\p{L}+) vê só o estado «Aberto» marcado$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  for (const estado of estados)
    await expect(page.getByRole("checkbox", { name: estado })).toBeChecked({
      checked: estado === "Aberto",
      ...SHOW,
    });
});

Then(
  /^(?:a|o) (\p{L}+) vê a descoberta ordenada por (data de publicação|prazo de entrega)$/u,
  async ({ browser }, name, order) => {
    const { page } = await actorFor(browser, name);

    await expect(page.getByLabel("Ordenar por")).toHaveValue(
      order === "prazo de entrega" ? "deadline" : "publicationDate",
      SHOW,
    );
  },
);

Then(/^(?:a|o) (\p{L}+) está na política de privacidade$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await expect(page).toHaveURL(/\/privacy$/, SHOW);
});

Then(/^o endereço da descoberta só indica a ordem por prazo de entrega$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect
    .poll(() => [...new URL(page.url()).searchParams.entries()], SHOW)
    .toEqual([["sort", "deadline"]]);
});

When(
  /^(?:a|o) (\p{L}+) filtra de seguida, sem esperar entre uma e outra, os lotes por:$/u,
  async ({ browser }, name, table: DataTable) => {
    const { page } = await actorFor(browser, name);

    const changes = table.hashes().map((row) => {
      const filter = row["filtro"]!;
      const label = filter === "distância" ? "Distância até" : dateFields.get(filter);

      if (label === undefined) throw new Error("Unknown filter " + filter);

      return {
        label,
        value: filter === "distância" ? row["valor"]!.replace(" km", "") : isoDate(row["valor"]!),
      };
    });

    await page.evaluate((all) => {
      for (const { label, value } of all) {
        const input = [...document.querySelectorAll("label")].find(
          (each) => each.textContent === label,
        )?.control;

        if (!(input instanceof HTMLInputElement)) throw new Error("No control " + label);

        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

        setter?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }, changes);
  },
);
