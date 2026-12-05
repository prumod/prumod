import type { Browser, BrowserContext, Page } from "@playwright/test";

// Must match baseURL in playwright.config.ts, which names the port once for the run.
export const ORIGIN = "http://127.0.0.1:" + process.env.PRUMOD_E2E_PORT;

type Actor = { context: BrowserContext; page: Page };

// The browser of each person in the scenario, by name. Cleared by closeActors.
const actors = new Map<string, Actor>();

export async function actorFor(browser: Browser, name: string): Promise<Actor> {
  const existing = actors.get(name);

  if (existing) return existing;

  const context = await browser.newContext({ baseURL: ORIGIN });
  const actor = { context, page: await context.newPage() };

  actors.set(name, actor);

  return actor;
}

// A person whose browser runs no JavaScript, to check what the server's HTML and the stylesheet show alone.
// Must be the scenario's first step for that person, because it creates their browser.
export async function actorWithoutScripts(browser: Browser, name: string): Promise<Actor> {
  if (actors.has(name)) throw new Error(name + " already has a browser that runs JavaScript.");

  const context = await browser.newContext({ baseURL: ORIGIN, javaScriptEnabled: false });
  const actor = { context, page: await context.newPage() };

  actors.set(name, actor);

  return actor;
}

export function actorNamed(name: string): Actor | undefined {
  return actors.get(name);
}

// Sets the system colour scheme the person's browser reports, and keeps it for later navigations.
export async function setSystemScheme(browser: Browser, name: string, scheme: "light" | "dark") {
  const { page } = await actorFor(browser, name);

  await page.emulateMedia({ colorScheme: scheme });
}

export async function closeActors() {
  for (const actor of actors.values()) await actor.context.close();

  actors.clear();
}
