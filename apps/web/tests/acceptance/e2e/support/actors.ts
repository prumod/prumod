import type { Browser, BrowserContext, Page } from "@playwright/test";
import { ownClientAddress } from "../../../support/clientAddress.js";

export const ORIGIN = "http://127.0.0.1:" + process.env.PRUMOD_E2E_PORT;

export type ServerFnResponse = { readonly url: string; readonly status: number };

type Actor = {
  context: BrowserContext;
  page: Page;
  serverFnResponses: ServerFnResponse[];
};

const actors = new Map<string, Actor>();
const cspViolations: string[] = [];

function recordCspViolation(label: string, message: string) {
  cspViolations.push(`[${label}] ${message}`);
}

function attachPageCspListener(page: Page, label: string) {
  page.on("console", (message) => {
    const text = message.text();

    if (text.startsWith("[CSP_VIOLATION]") || /content security policy/i.test(text)) {
      recordCspViolation(label, text);
    }
  });
}

export async function attachCspMonitor(context: BrowserContext, label: string) {
  await context.addInitScript(() => {
    window.addEventListener(
      "securitypolicyviolation",
      (event) => {
        console.error(
          `[CSP_VIOLATION] ${event.effectiveDirective} blocked ${event.blockedURI || "inline"}`,
        );
      },
      true,
    );
  });

  for (const page of context.pages()) attachPageCspListener(page, label);

  context.on("page", (page) => attachPageCspListener(page, label));
}

export function assertNoCspViolations() {
  if (cspViolations.length === 0) return;

  const reported = cspViolations.splice(0, cspViolations.length);

  throw new Error(`CSP policy violations reported in browser:\n${reported.join("\n")}`);
}

async function openActor(context: BrowserContext, name: string): Promise<Actor> {
  await attachCspMonitor(context, name);

  const page = await context.newPage();
  const serverFnResponses: ServerFnResponse[] = [];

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
    name,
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
    name,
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
  for (const actor of actors.values()) await actor.context.close();

  actors.clear();
  assertNoCspViolations();
}
