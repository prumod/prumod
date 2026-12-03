import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const SHOW = { timeout: 30_000 };

// The CAOP2025 codes of the concelhos that the browser scenarios name. The browser steps spell out
// the few places they use instead of importing the catalogue (its JSON does not load in Node).
const concelhoCodes = new Map([
  ["Leiria", "1009"],
  ["Pombal", "1015"],
]);

/** The element of a concelho's row in the location tree, by the concelho's name. */
export function concelhoRow(page: Page, concelho: string) {
  const code = concelhoCodes.get(concelho);

  if (code === undefined)
    throw new Error("The browser scenarios do not name the concelho " + concelho);

  return page.locator(`[data-place-id="${code}"]`);
}

/** Opens the location filter's panel, unless it is open already. */
export async function openPlaces(page: Page) {
  const button = page.getByRole("button", { name: "Locais", exact: true });

  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();

  await expect(page.getByRole("region", { name: "Escolher locais" })).toBeVisible(SHOW);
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
