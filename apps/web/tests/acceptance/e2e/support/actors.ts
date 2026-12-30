import type { Browser, BrowserContext, Page } from "@playwright/test";
import { ownClientAddress } from "../../../support/clientAddress.js";

export const ORIGIN = "http://127.0.0.1:" + process.env.PRUMOD_E2E_PORT;

export type ServerFnResponse = { readonly url: string; readonly status: number };

type Actor = {
  context: BrowserContext;
  page: Page;
  serverFnResponses: ServerFnResponse[];
  cspViolations: string[];
};

const actors = new Map<string, Actor>();

async function openActor(context: BrowserContext): Promise<Actor> {
  const page = await context.newPage();
  const serverFnResponses: ServerFnResponse[] = [];
  const cspViolations: string[] = [];

  page.on("response", (response) => {
    if (response.url().includes("/_serverFn/")) {
      serverFnResponses.push({ url: response.url(), status: response.status() });
    }
  });

  page.on("console", (message) => {
    const text = message.text();

    if (/content security policy/i.test(text)) cspViolations.push(text);
  });

  return { context, page, serverFnResponses, cspViolations };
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

export async function setSystemScheme(browser: Browser, name: string, scheme: "light" | "dark") {
  const { page } = await actorFor(browser, name);

  await page.emulateMedia({ colorScheme: scheme });
}

export async function closeActors() {
  const violations = [...actors.entries()].flatMap(([name, actor]) =>
    actor.cspViolations.map((message) => `[${name}] ${message}`),
  );

  for (const actor of actors.values()) await actor.context.close();

  actors.clear();

  if (violations.length > 0) {
    throw new Error(`CSP policy violations reported in browser console:\n${violations.join("\n")}`);
  }
}
