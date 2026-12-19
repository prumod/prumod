import { expandAllGroups } from "./support/groups.js";
import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import type { DataTable } from "playwright-bdd";
import { isoDate } from "../../support/tables.js";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";
import { concursoId, insertLote } from "./discovery.steps.js";

const SHOW = { timeout: 30_000 };

const { Before, After, Given, Then } = createBdd();

// The recolha table is the collector's; these steps write its rows as a run would have left them.
// The browser suite runs on the real clock, so the scenarios here use dates that have already passed.
async function clearRecolhas() {
  await database().query("DELETE FROM recolha_item; DELETE FROM recolha");
}

Before(async () => {
  await clearRecolhas();
});

After(async () => {
  await clearRecolhas();
});

const runs = new Map([
  ["correu sem concursos", { outcome: "ok", anuncios: 0 }],
  ["correu com concursos", { outcome: "ok", anuncios: 1 }],
  ["falhou", { outcome: "failed", anuncios: 0 }],
]);

// The Leiria company's point, as the installation seeds it (resetDatabase in support/database.ts).
const COMPANY_LATITUDE = 39.7436;
const COMPANY_LONGITUDE = -8.8071;
const EARTH_RADIUS_KM = 6371.0088;

/** «01/12/2026 17:00» → an instant in UTC; Lisbon is on UTC in winter, and the scenarios use winter dates. */
function instantOf(text: string) {
  const [day = "", time = ""] = text.split(" ");
  const [dd, mm, yyyy] = day.split("/");

  return `${yyyy}-${mm}-${dd}T${time}:00Z`;
}

Given(/^que nenhuma recolha de (\d{2}\/\d{2}\/\d{4}) correu$/, async ({}, date) => {
  await database().query("DELETE FROM recolha_item WHERE publication_date = $1", [isoDate(date)]);
  await database().query("DELETE FROM recolha WHERE publication_date = $1", [isoDate(date)]);
});

Given(
  /^que a recolha de (\d{2}\/\d{2}\/\d{4}) (correu sem concursos|correu com concursos|falhou)$/,
  async ({}, date, estado) => {
    const run = runs.get(estado);

    if (run === undefined) throw new Error("Unknown recolha state: " + estado);

    await database().query(
      `INSERT INTO recolha (publication_date, last_outcome, last_run_at, empreitada_anuncios)
       VALUES ($1, $2, now(), $3)
       ON CONFLICT (publication_date) DO UPDATE SET
         last_outcome = EXCLUDED.last_outcome,
         last_run_at = EXCLUDED.last_run_at,
         empreitada_anuncios = EXCLUDED.empreitada_anuncios`,
      [isoDate(date), run.outcome, run.anuncios],
    );
  },
);

// A table without «prazo de entrega» keeps each concurso's default deadline.
Given(
  /^que o Prumod tem os concursos, cada um com o lote 1 em Leiria, Leiria, Marrazes e Barosa:$/,
  async ({}, table: DataTable) => {
    for (const row of table.hashes()) {
      await insertLote(row["concurso"]!, {
        ...row,
        concurso: row["concurso"]!,
        lote: "1",
        distrito: "Leiria",
        concelho: "Leiria",
        freguesia: "União das freguesias de Marrazes e Barosa",
      });

      if (row["prazo de entrega"] !== undefined) {
        await database().query("UPDATE concurso SET deadline = $2 WHERE id = $1", [
          await concursoId(row["concurso"]!, row["entidade adjudicante"]),
          instantOf(row["prazo de entrega"]),
        ]);
      }
    }
  },
);

Given(
  /^que o Prumod tem o lote 1 do concurso «([^»]+)» a 62 km da empresa$/,
  async ({}, titulo) => {
    // A point due north of the company, on the sphere the listing measures on. The place names are
    // Marrazes': this lote's names are not shown, because its table is empty.
    const degrees = ((62 / EARTH_RADIUS_KM) * 180) / Math.PI;

    await database().query(
      `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, distrito_code,
                         concelho_code, freguesia_code, local_anuncio, latitude, longitude,
                         point_approximate, valor_cents, categoria_cpv)
       VALUES ($1, $2, 1, $3, 'freguesia', '100934', '10', '1009', '100934', '[]', $4, $5,
               false, 22000000, '1')`,
      [
        randomUUID(),
        await concursoId(titulo),
        titulo + " (lote 1)",
        COMPANY_LATITUDE + degrees,
        COMPANY_LONGITUDE,
      ],
    );
  },
);

// The page of Ana, the one person these scenarios use. Each check waits until the listing has loaded,
// so a missing message or lote means something.
async function anaPage(browser: Browser): Promise<Page> {
  const { page } = await actorFor(browser, "Ana");

  await expect(page.getByRole("heading", { name: "Concursos dentro do raio" })).toBeVisible(SHOW);
  await expect(page.getByRole("status").filter({ hasText: /lotes?$/ })).toBeVisible(SHOW);

  return page;
}

Then(/^a descoberta mostra a mensagem «([^»]+)»$/, async ({ browser }, message) => {
  const page = await anaPage(browser);

  await expect(page.getByText(message, { exact: true })).toBeVisible(SHOW);
});

Then(/^a descoberta não mostra «([^»]+)»$/, async ({ browser }, message) => {
  const page = await anaPage(browser);

  await expect(page.getByText(message, { exact: true })).toHaveCount(0);
});

Then(/^a descoberta não mostra nenhuma mensagem de recolha$/, async ({ browser }) => {
  const page = await anaPage(browser);

  await expect(page.getByRole("region", { name: "Recolha" })).toHaveCount(0);
});

Then(/^a descoberta não mostra nenhum aviso de recolha falhada$/, async ({ browser }) => {
  const page = await anaPage(browser);

  await expect(page.getByRole("region", { name: "Recolha" })).toHaveCount(0);
});

Then(/^a descoberta mostra um só aviso: «([^»]+)»$/, async ({ browser }, title) => {
  const page = await anaPage(browser);
  const notices = page.getByRole("region", { name: "Recolha" });

  await expect(notices).toHaveCount(1);
  await expect(notices.getByText(title, { exact: true })).toBeVisible(SHOW);
});

Then(
  /^o aviso lista estas datas, cada uma com a sua ligação ao Diário da República:$/,
  async ({ browser }, table: DataTable) => {
    const page = await anaPage(browser);
    const links = page.getByRole("region", { name: "Recolha" }).getByRole("link");
    const rows = table.hashes();

    await expect(links).toHaveText(
      rows.map((row) => row["ligação"]!),
      SHOW,
    );

    for (let index = 0; index < rows.length; index += 1)
      await expect(links.nth(index)).toHaveAttribute("href", /^https:\/\/diariodarepublica\.pt\//);
  },
);

Then(/^o aviso não mostra mais nada além destas datas e ligações$/, async ({ browser }) => {
  const page = await anaPage(browser);
  const notice = page.getByRole("region", { name: "Recolha" });

  // Only the title paragraph, and in each list item nothing but its link.
  await expect(notice.locator("p")).toHaveCount(1);

  const extra = await notice
    .locator("li")
    .evaluateAll(
      (items) =>
        items.filter(
          (item) => item.textContent?.trim() !== item.querySelector("a")?.textContent?.trim(),
        ).length,
    );

  expect(extra).toBe(0);
});

Then(/^a tabela lista os lotes:$/, async ({ browser }, table: DataTable) => {
  const page = await anaPage(browser);

  await expandAllGroups(page);
  await expect(page.locator("tbody[aria-label] tr[data-lote-id]")).toHaveCount(
    table.hashes().length,
    SHOW,
  );

  const listed = await page.locator("tbody[aria-label]").evaluateAll((bodies) =>
    bodies.flatMap((body) =>
      Array.from(body.querySelectorAll("tr[data-lote-id]")).map((row) => {
        const cells = Array.from(row.querySelectorAll("td")).map(
          (cell) => cell.textContent?.trim() ?? "",
        );

        // The lote, and the distância, which is the eighth column.
        return [body.getAttribute("aria-label") ?? "", cells[0] ?? "", cells[7] ?? ""];
      }),
    ),
  );

  expect(listed).toEqual(
    table.hashes().map((row) => [row["concurso"], row["lote"], row["distância"]]),
  );
});

Then(/^a tabela não lista o concurso «([^»]+)»$/, async ({ browser }, titulo) => {
  const page = await anaPage(browser);

  await expect(page.locator(`tbody[aria-label="${titulo}"]`)).toHaveCount(0);
});
