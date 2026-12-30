import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Request,
} from "@playwright/test";
import { ownClientAddress } from "../../../support/clientAddress.js";
import { runningWorkerQueries } from "./database.js";

export const ORIGIN = "http://127.0.0.1:" + process.env.PRUMOD_E2E_PORT;

const SETTLED = { timeout: 30_000 };

const traffic = new WeakMap<BrowserContext, { unanswered: Set<Request>; closing: boolean }>();

const held = new Set<() => void>();

export async function openBrowser(browser: Browser, options: BrowserContextOptions = {}) {
  const context = await browser.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: ownClientAddress(),
    ...options,
  });

  const unanswered = new Set<Request>();
  const state = { unanswered, closing: false };

  traffic.set(context, state);

  await context.route("**/*", (route) => (state.closing ? route.abort() : route.continue()));

  let loadingDocument = false;

  context.on("request", (request) => {
    loadingDocument ||= request.isNavigationRequest();
    unanswered.add(request);
  });
  context.on("page", (page) => {
    page.on("framenavigated", (frame) => {
      if (!loadingDocument || frame !== page.mainFrame()) return;

      loadingDocument = false;
      unanswered.clear();
    });
  });
  context.on("response", (response) => unanswered.delete(response.request()));
  context.on("requestfailed", (request) => unanswered.delete(request));

  return context;
}

export function holdRequests() {
  let open = () => {};

  const released = new Promise<void>((resolve) => {
    open = resolve;
  });

  const release = () => {
    held.delete(release);
    open();
  };

  held.add(release);

  return { released, release };
}

export async function closeBrowser(context: BrowserContext) {
  const state = traffic.get(context);

  if (!state) throw new Error("This browser was not opened with openBrowser.");

  state.closing = true;

  for (const release of held) release();

  await Promise.all(context.pages().map((page) => page.unrouteAll({ behavior: "wait" })));

  await expect
    .poll(() => [...state.unanswered].map((request) => request.url()), {
      ...SETTLED,
      message: "requests without an answer when the scenario ended",
    })
    .toEqual([]);

  await context.close();

  await expect
    .poll(runningWorkerQueries, {
      ...SETTLED,
      message: "queries the Worker still ran when the scenario ended",
    })
    .toBe(0);
}
