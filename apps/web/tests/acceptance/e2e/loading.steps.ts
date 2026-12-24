import { expect, type Browser, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { actorFor } from "./support/actors.js";

const SHOW = { timeout: 30_000 };

const { Before, Given, When, Then } = createBdd();

declare global {
  interface Window {
    // Every layout shift since the document started, collected by recordShifts.
    prumodShift?: number;
  }
}

// Runs before the page's own markup, so it sees every shift.
const recordShifts = `
window.prumodShift = 0;
new PerformanceObserver(function (list) {
  list.getEntries().forEach(function (entry) { window.prumodShift += entry.value; });
}).observe({ type: "layout-shift", buffered: true });
`;

// The page's parts, the same for the placeholder and for the loaded page.
const parts = [
  "h1",
  "[data-size-name=profile]",
  "[data-size-name=filters]",
  "[data-size-name=places]",
  "[data-size-name=assistant]",
  '[aria-label="Pedidos sugeridos"]',
  '[role="log"]',
  "main form",
  "main h3",
  "footer",
];

type Place = { readonly part: string; readonly top: number; readonly height: number };

/** Where each part of the page stands. Only the parts that are there are listed. */
function placesOf(page: Page) {
  return page.evaluate(
    (selectors): Place[] =>
      selectors.flatMap((part) => {
        const box = document.querySelector(part)?.getBoundingClientRect();

        return box === undefined || box.height === 0
          ? []
          : [{ part, top: Math.round(box.top + scrollY), height: Math.round(box.height) }];
      }),
    parts,
  );
}

const DATA = /\/_serverFn\/|\/api\/auth\/get-session/;

let release: (() => void) | undefined;
let whileLoading: readonly Place[] = [];

Before(() => {
  release = undefined;
  whileLoading = [];
});

async function openWithoutData(browser: Browser, name: string, path: string) {
  const { page } = await actorFor(browser, name);

  const arrived = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.addInitScript(recordShifts);
  await page.route(DATA, async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready.then(() => null));

  whileLoading = await placesOf(page);
}

Given(/^que a Ana já abriu a descoberta neste dispositivo$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await page.goto("/");
  await expect(page.locator("tbody[aria-label]").first()).toBeVisible(SHOW);
  // The assistant's conversation has been read: only then can a request be sent.
  await expect(page.getByRole("button", { name: "Enviar", exact: true })).toBeEnabled(SHOW);
});

When(/^a Ana abre a descoberta com os dados ainda por chegar$/, ({ browser }) =>
  openWithoutData(browser, "Ana", "/"),
);

When(/^a Ana abre o perfil da empresa com os dados ainda por chegar$/, ({ browser }) =>
  openWithoutData(browser, "Ana", "/empresa"),
);

When(/^os dados chegam$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  release?.();
  // The placeholder is disabled and out of reach; the loaded page's form is not.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible(SHOW);
  await page.waitForLoadState("networkidle");
});

Then(/^nada na página da Ana mudou de lugar$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  expect(whileLoading.length).toBeGreaterThan(2);
  expect(await placesOf(page)).toEqual(whileLoading);
  // Sideways moves of a pixel or two, when the web font arrives, add up to less than this.
  expect(await page.evaluate(() => window.prumodShift)).toBeLessThan(0.002);
});
