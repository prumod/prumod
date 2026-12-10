import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";
import { markerOf, openPlaces } from "./support/places.js";

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

// The map keeps its view in its own attributes: data-view-box is the view now, data-fit-view-box the
// view that opens, and data-zoom the zoom. A drag stores the view before it moves, for the step that
// checks the move.
const viewBeforeDrag = new WeakMap<Page, string>();

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function mapOf(page: Page) {
  return page.getByRole("group", { name: "Mapa dos locais" });
}

function zoomButton(page: Page, name: string) {
  return page
    .getByRole("group", { name: "Vista do mapa" })
    .getByRole("button", { name, exact: true });
}

async function zoomIn(page: Page) {
  await zoomButton(page, "+").click();
}

async function dragMap(page: Page) {
  const map = mapOf(page);

  await expect(map).toBeVisible(SHOW);
  viewBeforeDrag.set(page, (await map.getAttribute("data-view-box")) ?? "");

  // The mouse presses the map's centre, so the map must be on the screen first.
  await map.scrollIntoViewIfNeeded();

  const box = await map.boundingBox();

  if (box === null) throw new Error("The map has no box to drag.");

  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 80, y - 40, { steps: 10 });
  await page.mouse.up();
}

// The view that a drag left when the button was released outside the map.
const viewAfterRelease = new WeakMap<Page, string>();

/** Presses the map's centre, moves, and releases the button to the right of the map, outside it. */
async function dragMapAndReleaseOutside(page: Page) {
  const map = mapOf(page);

  await expect(map).toBeVisible(SHOW);
  await map.scrollIntoViewIfNeeded();

  const box = await map.boundingBox();
  const viewport = page.viewportSize();

  if (box === null || viewport === null) throw new Error("The map has no box to drag.");

  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const outside = Math.min(box.x + box.width + 40, viewport.width - 2);

  if (outside <= box.x + box.width) throw new Error("There is no room outside the map to release.");

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 5 });
  await page.mouse.move(outside, y, { steps: 10 });
  await page.mouse.up();

  viewAfterRelease.set(page, (await map.getAttribute("data-view-box")) ?? "");
}

/** The Dado that seeds a lote with no place: «Vários locais» gives it no point and no marker. */
async function insertUnplacedLote(titulo: string) {
  const existing = await database().query<{ id: string }>(
    "SELECT id FROM concurso WHERE titulo = $1",
    [titulo],
  );

  const concursoId = existing.rows[0]?.id ?? (await insertConcurso(titulo));

  await database().query(
    `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, distrito_code,
                       concelho_code, freguesia_code, local_anuncio, latitude, longitude,
                       point_approximate, valor_cents, categoria_cpv)
     VALUES ($1, $2, 1, $3, 'variosLocais', NULL, NULL, NULL, NULL, '[]', NULL, NULL, false,
             22000000, '1')`,
    [randomUUID(), concursoId, titulo + " (lote 1)"],
  );
}

async function insertConcurso(titulo: string) {
  const entidade = await database().query<{ id: string }>(
    "SELECT id FROM entidade_adjudicante WHERE designacao = 'Município de teste' LIMIT 1",
  );

  const entidadeId = entidade.rows[0]?.id ?? randomUUID();

  if (entidade.rows[0] === undefined)
    await database().query(
      `INSERT INTO entidade_adjudicante (id, nipc_flag, designacao, designacao_normalizada)
       VALUES ($1, true, 'Município de teste', 'município de teste')`,
      [entidadeId],
    );

  const id = randomUUID();

  await database().query(
    `INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, deadline, alterado,
                           intencao_cancelamento, lotes_alterados)
     VALUES ($1, $2, $3, '', '2026-12-02', now() + interval '30 days', false, false, false)`,
    [id, entidadeId, titulo],
  );

  return id;
}

// Preconditions

Given(
  /^que o Prumod tem o lote 1 do concurso «([^»]+)» com o local «Vários locais»$/,
  async ({ $testInfo: _testInfo }, titulo) => {
    await insertUnplacedLote(titulo);
  },
);

// Actions

Given(/^(?:a|o) (\p{L}+) abriu o filtro de locais$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await openPlaces(page);
});

When(/^(?:a|o) (\p{L}+) (?:amplia|ampliou) o mapa com «\+»$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await zoomIn(page);
});

When(/^(?:a|o) (\p{L}+) arrasta o mapa$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await dragMap(page);
});

Given(/^(?:a|o) (\p{L}+) ampliou e deslocou o mapa$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await zoomIn(page);
  await dragMap(page);
});

Given(
  /^(?:a|o) (\p{L}+) arrastou o mapa e largou o botão do rato fora dele$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await dragMapAndReleaseOutside(page);
  },
);

When(
  /^(?:a|o) (\p{L}+) move o rato sobre o mapa sem premir nenhum botão$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const box = await mapOf(page).boundingBox();

    if (box === null) throw new Error("The map has no box.");

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 + 30, { steps: 5 });
  },
);

When(
  /^(?:a|o) (\p{L}+) arrasta o mapa a partir do marcador do concelho de (.+) e termina sobre o mesmo marcador$/u,
  async ({ browser }, name, concelho) => {
    const { page } = await actorFor(browser, name);
    const box = await markerOf(page, concelho).locator("circle").boundingBox();

    if (box === null) throw new Error("The marker has no box to drag from.");

    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 40, y - 20, { steps: 5 });
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.up();
  },
);

When(/^(?:a|o) (\p{L}+) repõe a vista do mapa com «Repor»$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await zoomButton(page, "Repor").click();
});

When(
  /^(?:a|o) (\p{L}+) (?:clica|clicou) no marcador do concelho de (.+) no mapa$/u,
  async ({ browser }, name, concelho) => {
    const { page } = await actorFor(browser, name);

    await markerOf(page, concelho).click();
  },
);

// Observations

Then(
  /^(?:a|o) (\p{L}+) vê no mapa a marca da empresa em (.+) e o círculo do raio de (\d+) km$/u,
  async ({ browser }, name, locationLabel, radiusKm) => {
    const { page } = await actorFor(browser, name);

    await expect(
      page.getByRole("img", { name: `Empresa em ${locationLabel}`, exact: true }),
    ).toBeAttached(SHOW);
    await expect(page.locator(`[data-map-radius="${radiusKm}"]`)).toBeAttached(SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no mapa os limites dos concelhos e distritos da CAOP e a atribuição «([^»]+)»$/u,
  async ({ browser }, name, attribution) => {
    const { page } = await actorFor(browser, name);

    await expect(page.locator("[data-map-outline] path").first()).toBeAttached(SHOW);
    await expect(page.locator("[data-map-border]")).toBeAttached(SHOW);
    await expect(page.getByText(attribution, { exact: true })).toBeVisible(SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o marcador do concelho de (.+?) com (\d+) lotes maior do que o marcador do concelho de (.+?) com (\d+) lote$/u,
  async ({ browser }, name, larger, lotesLarger, smaller, lotesSmaller) => {
    const { page } = await actorFor(browser, name);

    const radiusOf = async (concelho: string) =>
      Number(await markerOf(page, concelho).locator("circle").getAttribute("r"));

    await expect(markerOf(page, larger)).toHaveAttribute("data-lotes", String(lotesLarger), SHOW);
    await expect(markerOf(page, smaller)).toHaveAttribute("data-lotes", String(lotesSmaller), SHOW);
    expect(await radiusOf(larger)).toBeGreaterThan(await radiusOf(smaller));
  },
);

Then(
  /^(?:a|o) (\p{L}+) não vê marcador no mapa para «([^»]+)», «([^»]+)» nem «([^»]+)»$/u,
  async ({ browser }, name, first, second, third) => {
    const { page } = await actorFor(browser, name);

    for (const label of [first, second, third])
      await expect(
        mapOf(page).getByRole("button", { name: new RegExp(escapeRegExp(label)) }),
      ).toHaveCount(0, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o marcador do concelho de (.+) no mapa com (\d+) lotes?, fora do círculo do raio$/u,
  async ({ browser }, name, concelho, lotes) => {
    const { page } = await actorFor(browser, name);
    const marker = markerOf(page, concelho);

    await expect(marker).toHaveAttribute("data-lotes", String(lotes), SHOW);
    await expect(marker).toHaveAttribute("data-inside-radius", "false", SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê na identificação do marcador de (.+) «([^»]+)»$/u,
  async ({ browser }, name, concelho, text) => {
    const { page } = await actorFor(browser, name);

    await expect(markerOf(page, concelho)).toHaveAccessibleName(
      new RegExp(escapeRegExp(text)),
      SHOW,
    );
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê no mapa um marcador tracejado com (\d+) para o concelho de (.+)$/u,
  async ({ browser }, name, lotes, concelho) => {
    const { page } = await actorFor(browser, name);
    const marker = markerOf(page, concelho);

    await expect(marker).toHaveAttribute("data-lotes", String(lotes), SHOW);
    await expect(marker.locator("circle")).toHaveAttribute("stroke-dasharray", /\d/, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê o marcador do concelho de (.+) selecionado no mapa$/u,
  async ({ browser }, name, concelho) => {
    const { page } = await actorFor(browser, name);

    await expect(markerOf(page, concelho)).toHaveAttribute("aria-pressed", "true", SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê a seleção de locais vazia no mapa e na árvore$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await expect(page.locator('[data-map-marker][aria-pressed="true"]')).toHaveCount(0, SHOW);
    await expect(
      page.getByRole("region", { name: "Escolher locais" }).locator("input:checked"),
    ).toHaveCount(0, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê, ao abrir o filtro de locais, a seleção de locais vazia$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await openPlaces(page);

    await expect(page.locator('[data-map-marker][aria-pressed="true"]')).toHaveCount(0, SHOW);
    await expect(
      page.getByRole("region", { name: "Escolher locais" }).locator("input:checked"),
    ).toHaveCount(0, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê a vista do mapa mais ampliada do que ao abrir$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const map = mapOf(page);

    await expect(map).toBeVisible(SHOW);
    expect(Number(await map.getAttribute("data-zoom"))).toBeGreaterThan(1);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê a vista do mapa deslocada em relação à posição anterior$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    await expect(mapOf(page)).not.toHaveAttribute(
      "data-view-box",
      viewBeforeDrag.get(page) ?? "",
      SHOW,
    );
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê a vista do mapa na posição em que largou o botão$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    expect(await mapOf(page).getAttribute("data-view-box")).toBe(viewAfterRelease.get(page));
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê a vista do mapa voltar ao enquadramento inicial do círculo e dos marcadores$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const map = mapOf(page);

    await expect(map).toHaveAttribute("data-zoom", "1", SHOW);
    expect(await map.getAttribute("data-view-box")).toBe(
      await map.getAttribute("data-fit-view-box"),
    );
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê a vista do mapa no enquadramento inicial do círculo e dos marcadores$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const map = mapOf(page);

    await expect(map).toHaveAttribute("data-zoom", "1", SHOW);
    expect(await map.getAttribute("data-view-box")).toBe(
      await map.getAttribute("data-fit-view-box"),
    );
  },
);
