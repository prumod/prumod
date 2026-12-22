import type { Browser, BrowserContext, Page } from "@playwright/test";
import { ownClientAddress } from "../../../support/clientAddress.js";

// Must match baseURL in playwright.config.ts, which names the port once for the run.
export const ORIGIN = "http://127.0.0.1:" + process.env.PRUMOD_E2E_PORT;

/** A server function response the person's page received: its URL and the HTTP status on the wire. */
export type ServerFnResponse = { readonly url: string; readonly status: number };

type Actor = {
  context: BrowserContext;
  page: Page;
  /** Every `/_serverFn/` response the page received since the browser was created. */
  serverFnResponses: ServerFnResponse[];
};

// The browser of each person in the scenario, by name. Cleared by closeActors.
const actors = new Map<string, Actor>();

async function openActor(context: BrowserContext): Promise<Actor> {
  const page = await context.newPage();
  const serverFnResponses: ServerFnResponse[] = [];

  // Only the status is read: the body of a refusal is not needed to know what the page received.
  page.on("response", (response) => {
    if (response.url().includes("/_serverFn/")) {
      serverFnResponses.push({ url: response.url(), status: response.status() });
    }
  });

  return { context, page, serverFnResponses };
}

export async function actorFor(browser: Browser, name: string): Promise<Actor> {
  const existing = actors.get(name);

  if (existing) return existing;

  const actor = await openActor(
    await browser.newContext({ baseURL: ORIGIN, extraHTTPHeaders: ownClientAddress() }),
  );

  actors.set(name, actor);

  return actor;
}

// A person whose browser runs no JavaScript, to check what the server's HTML and the stylesheet show alone.
// Must be the scenario's first step for that person, because it creates their browser.
export async function actorWithoutScripts(browser: Browser, name: string): Promise<Actor> {
  if (actors.has(name)) throw new Error(name + " already has a browser that runs JavaScript.");

  const actor = await openActor(
    await browser.newContext({
      baseURL: ORIGIN,
      extraHTTPHeaders: ownClientAddress(),
      javaScriptEnabled: false,
    }),
  );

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
