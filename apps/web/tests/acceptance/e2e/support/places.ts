import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOW = { timeout: 30_000 };

// The CAOP2025 codes of the concelhos that the browser scenarios name. The browser steps spell out
// the few places they use instead of importing the catalogue (its JSON does not load in Node).
const concelhoCodes = new Map([
  ["Figueira da Foz", "0605"],
  ["Leiria", "1009"],
  ["Pombal", "1015"],
]);

/** The concelho's code, which the map's markers and rows carry as data attributes. */
export function codeOf(concelho: string) {
  const code = concelhoCodes.get(concelho);

  if (code === undefined)
    throw new Error("The browser scenarios do not name the concelho " + concelho);

  return code;
}

/** The map's marker of a concelho, by the concelho's name. */
export function markerOf(page: Page, concelho: string) {
  return page.locator(`[data-map-marker="${codeOf(concelho)}"]`);
}

/** The element of a concelho's row in the location tree, by the concelho's name. */
export function concelhoRow(page: Page, concelho: string) {
  return page.locator(`[data-place-id="${codeOf(concelho)}"]`);
}

/** Opens the location filter's panel, unless it is open already. */
export async function openPlaces(page: Page) {
  const button = page.getByRole("button", { name: "Locais", exact: true });

  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();

  await expect(page.getByRole("region", { name: "Escolher locais" })).toBeVisible(SHOW);
}

/** Closes the location filter's popover, unless it is closed already, as a person does before
 * reaching what it covers. */
export async function closePlaces(page: Page) {
  const button = page.getByRole("button", { name: "Locais", exact: true });

  if ((await button.getAttribute("aria-expanded")) === "true") await button.click();

  await expect(page.getByRole("region", { name: "Escolher locais" })).toHaveCount(0, SHOW);
}

/** Ticks one place of the location tree, by the name the person reads («concelho de Pombal»). */
export async function tickPlace(page: Page, label: string) {
  await page.getByRole("checkbox", { name: label, exact: true }).check();
}

/** Opens the location filter, ticks the places and applies them as the filter. */
export async function applyPlaces(page: Page, labels: readonly string[]) {
  await openPlaces(page);

  for (const label of labels) await tickPlace(page, label);

  await page.getByRole("button", { name: "Filtrar por estes locais", exact: true }).click();
}
