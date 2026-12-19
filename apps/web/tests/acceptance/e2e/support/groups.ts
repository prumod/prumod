import { expect, type Page } from "@playwright/test";

const SHOW = { timeout: 30_000 };

export async function showLotes(page: Page, titulo: string) {
  const group = page.getByRole("rowgroup", { name: titulo, exact: true });
  const toggle = group.getByRole("button", { name: /^(Expandir|Recolher) o grupo «/ });

  if ((await toggle.getAttribute("aria-expanded")) === "false") {
    await toggle.focus();
    await toggle.press("Enter");
  }

  await expect(group.locator("tr[data-lote-id]").first()).toBeVisible(SHOW);
}

export async function expandAllGroups(page: Page) {
  const groups = page.locator("tbody[aria-label]");

  await expect(groups.first()).toBeVisible(SHOW);

  for (const group of await groups.all())
    await group.getByRole("button", { name: /^Expandir o grupo «/ }).click();
}
