import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOW = { timeout: 30_000 };

const concelhoCodes = new Map([
  ["Figueira da Foz", "0605"],
  ["Leiria", "1009"],
  ["Pombal", "1015"],
]);

export function codeOf(concelho: string) {
  const code = concelhoCodes.get(concelho);

  if (code === undefined)
    throw new Error("The browser scenarios do not name the concelho " + concelho);

  return code;
}

export function markerOf(page: Page, concelho: string) {
  return page.locator(`[data-map-marker="${codeOf(concelho)}"]`);
}

export function concelhoRow(page: Page, concelho: string) {
  return page.locator(`[data-place-id="${codeOf(concelho)}"]`);
}

export async function openPlaces(page: Page) {
  const button = page.getByRole("button", { name: "Locais", exact: true });

  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();

  await expect(page.getByRole("region", { name: "Escolher locais" })).toBeVisible(SHOW);
}

export async function closePlaces(page: Page) {
  const button = page.getByRole("button", { name: "Locais", exact: true });

  if ((await button.getAttribute("aria-expanded")) === "true") await button.click();

  await expect(page.getByRole("region", { name: "Escolher locais" })).toHaveCount(0, SHOW);
}

export async function tickPlace(page: Page, label: string) {
  await page.getByRole("checkbox", { name: label, exact: true }).check();
}

export async function applyPlaces(page: Page, labels: readonly string[]) {
  await openPlaces(page);

  for (const label of labels) await tickPlace(page, label);

  await page.getByRole("button", { name: "Filtrar por estes locais", exact: true }).click();
}
