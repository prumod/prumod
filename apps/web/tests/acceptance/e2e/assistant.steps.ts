import { expect, type Browser, type Page, type Route } from "@playwright/test";
import { createBdd, type DataTable } from "playwright-bdd";
import { z } from "zod";
import { addSessionCookies, signInWithFakeGoogle } from "../../support/testAuth.js";
import { concursoId, insertLote } from "./discovery.steps.js";
import { actorFor, ORIGIN } from "./support/actors.js";
import { database } from "./support/database.js";
import {
  lastRefusalCacheControl,
  recordRefusalStatus,
  resetRefusalStatus,
} from "./support/refusal.js";
import { ownClientAddress } from "../../support/clientAddress.js";

const SHOW = { timeout: 30_000 };

const { Before, After, Given, When, Then } = createBdd();

let sendMessageRequest:
  | { url: string; headers: Record<string, string>; postData: string }
  | undefined;

let releaseHeldRequest: (() => void) | undefined;

/** Releases the reply that a step held back, so the panel shows its answer. */
export function releaseHeldAssistantRequest() {
  releaseHeldRequest?.();
  releaseHeldRequest = undefined;
}

async function clearAssistantTables() {
  await database().query(
    "DELETE FROM assistant_step; DELETE FROM assistant_run; DELETE FROM conversation_message; DELETE FROM conversation; DELETE FROM assistant_usage",
  );
}

Before(async () => {
  resetRefusalStatus();
  releaseHeldRequest = undefined;
  await clearAssistantTables();
});

After(async () => {
  releaseHeldRequest?.();
  releaseHeldRequest = undefined;
  await clearAssistantTables();
});

/**
 * Runs `work` on the discovery page of a signed-in person made for it alone, so a request the
 * page makes can be learned and sent again with another person's session or origin.
 */
export async function withLearnerPage<T>(
  browser: Browser,
  request: Parameters<typeof signInWithFakeGoogle>[0],
  work: (page: Page) => Promise<T>,
) {
  const identity = {
    sub: "google-assistant-learner",
    email: "assistant-learner@exemplo.test",
    emailVerified: true,
    name: "Assistant Learner",
  };

  await database().query(
    'INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true) ON CONFLICT (id) DO NOTHING',
    ["user-assistant-learner", identity.name, identity.email],
  );
  await database().query(
    `INSERT INTO account (id, "accountId", "providerId", "userId")
     VALUES ('account-assistant-learner', $1, 'google', 'user-assistant-learner')
     ON CONFLICT (id) DO NOTHING`,
    [identity.sub],
  );
  await database().query(
    `INSERT INTO user_access (user_id, administrator, approved, status, company_id)
     VALUES ('user-assistant-learner', false, true, 'approved', (SELECT id FROM company LIMIT 1))
     ON CONFLICT (user_id) DO NOTHING`,
  );

  const cookies = await signInWithFakeGoogle(request, ORIGIN, identity);

  const context = await browser.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: ownClientAddress(),
  });

  try {
    await addSessionCookies(context, ORIGIN, cookies);

    const page = await context.newPage();

    await page.goto("/");

    return await work(page);
  } finally {
    await context.close();
  }
}

async function learnSendMessageRequest(
  browser: Browser,
  request: Parameters<typeof signInWithFakeGoogle>[0],
) {
  return withLearnerPage(browser, request, async (page) => {
    const panel = page.getByRole("region", { name: "Assistente" });

    await expect(panel.getByLabel("Mensagem")).toBeVisible(SHOW);
    await panel.getByLabel("Mensagem").fill("o que há hoje até 30 km?");

    const requested = page.waitForRequest(
      (each) => each.method() === "POST" && each.url().includes("/_serverFn/"),
      SHOW,
    );

    await panel.getByRole("button", { name: "Enviar" }).click();

    const found = await requested;
    const { cookie: _cookie, origin: _origin, ...headers } = await found.allHeaders();
    const postData = found.postData() ?? "";

    await expect(panel.getByRole("list", { name: "Passos dados" })).toBeVisible(SHOW);
    await clearAssistantTables();

    return { url: found.url(), headers, postData };
  });
}

// Preconditions

Given(
  /^que o Prumod tem concursos publicados (?:hoje e anteriores|hoje):$/,
  async ({}, table: DataTable) => {
    for (const row of table.hashes()) {
      const titulo = row["concurso"]!;

      await insertLote(titulo, { ...row, lote: "1" });
      const id = await concursoId(titulo);

      const dateExpr =
        row["quando"] === "hoje"
          ? "(now() AT TIME ZONE 'Europe/Lisbon')::date"
          : "((now() AT TIME ZONE 'Europe/Lisbon')::date - interval '1 day')::date";

      await database().query(`UPDATE concurso SET publication_date = ${dateExpr} WHERE id = $1`, [
        id,
      ]);
    }
  },
);

Given(
  /^(?:a|o) (\p{L}+) enviou ao assistente o pedido «([^»]+)»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    await panel.getByLabel("Mensagem").fill(text);
    await panel.getByRole("button", { name: "Enviar" }).click();
    await expect(panel.getByRole("list", { name: "Passos dados" })).toBeVisible(SHOW);
  },
);

Given(
  /^que a conversa d(?:a|o) (\p{L}+) ficou resumida até ao pedido «([^»]+)»$/u,
  async ({}, _name, text) => {
    // The summary is stored with the last message it covers, as a compaction would have done.
    await database().query(
      `INSERT INTO conversation_summary (conversation_id, message_id, text)
       SELECT conversation_id, id, 'Resumo do que foi pedido antes.'
         FROM conversation_message WHERE text = $1`,
      [text],
    );
  },
);

// Actions

When(
  /^(?:a|o) (\p{L}+) tenta enviar um pedido vazio ao assistente$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    await panel.getByLabel("Mensagem").fill("   ");
    await panel.getByRole("button", { name: "Enviar" }).click();
  },
);

When(
  /^(?:a|o) (\p{L}+) envia ao assistente o pedido «([^»]+)»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    await panel.getByLabel("Mensagem").fill(text);
    await panel.getByRole("button", { name: "Enviar" }).click();
  },
);

When(
  /^(?:a|o) (\p{L}+) envia ao assistente o pedido «([^»]+)» enquanto o servidor ainda responde$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    let heldRoute: Route | undefined;

    await page.route("**/_serverFn/**", async (route) => {
      if (route.request().method() === "POST" && heldRoute === undefined) {
        heldRoute = route;
        await new Promise<void>((resolve) => {
          releaseHeldRequest = resolve;
        });
      }

      await route.continue();
    });

    await panel.getByLabel("Mensagem").fill(text);
    await panel.getByRole("button", { name: "Enviar" }).click();
  },
);

When(
  /^(?:a|o) (\p{L}+) abre a descoberta enquanto o servidor ainda carrega a conversa$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);

    const released = new Promise<void>((resolve) => {
      releaseHeldRequest = resolve;
    });

    // Holds the answer of getConversation, the only one that carries a next position.
    await page.route("**/_serverFn/**", async (route) => {
      if (route.request().method() !== "GET") return route.continue();

      const response = await route.fetch();

      if ((await response.text()).includes("nextPosition")) await released;

      return route.fulfill({ response });
    });

    await page.goto("/");
    await expect(
      page.getByRole("region", { name: "Assistente" }).getByLabel("Mensagem"),
    ).toBeVisible(SHOW);
  },
);

When(
  /^(?:a|o) (\p{L}+) envia um pedido ao assistente diretamente ao servidor$/u,
  async ({ browser, request }, name) => {
    const actor = await actorFor(browser, name);

    sendMessageRequest ??= await learnSendMessageRequest(browser, request);

    const response = await actor.context.request.post(sendMessageRequest.url, {
      headers: { ...sendMessageRequest.headers, origin: ORIGIN },
      data: sendMessageRequest.postData,
      maxRedirects: 0,
    });

    recordRefusalStatus(response.status());
    await response.dispose();
  },
);

When(
  /^(?:a|o) (\p{L}+) envia um pedido ao assistente diretamente ao servidor com origem externa$/u,
  async ({ browser, request }, name) => {
    const actor = await actorFor(browser, name);

    sendMessageRequest ??= await learnSendMessageRequest(browser, request);

    const response = await actor.context.request.post(sendMessageRequest.url, {
      headers: { ...sendMessageRequest.headers, origin: "https://origem-externa.exemplo" },
      data: sendMessageRequest.postData,
      maxRedirects: 0,
    });

    recordRefusalStatus(response.status());
    await response.dispose();
  },
);

/** A node of TanStack Start's seroval encoding of a server function's body: an object has its keys `k` and values `v`. */
type SerovalNode = {
  t?: number;
  s?: string | number;
  p?: { k: string[]; v: SerovalNode[] };
};

const serovalNodeSchema: z.ZodType<SerovalNode> = z.lazy(() =>
  z.looseObject({
    t: z.number().optional(),
    s: z.union([z.string(), z.number()]).optional(),
    p: z.looseObject({ k: z.array(z.string()), v: z.array(serovalNodeSchema) }).optional(),
  }),
);

const serovalBodySchema = z.looseObject({ t: serovalNodeSchema });

/** Sets the node of `key` among the properties of the node that holds it, wherever it is nested. */
function setProperty(node: SerovalNode, key: string, value: SerovalNode): boolean {
  const at = node.p?.k.indexOf(key) ?? -1;

  if (node.p !== undefined && at !== -1) {
    node.p.v[at] = value;

    return true;
  }

  return (node.p?.v ?? []).some((child) => setProperty(child, key, value));
}

/** The learned request with the number `value` as the property `key` of its body, wherever it is nested. */
export function withNumberProperty(postData: string, key: string, value: number): string {
  const body = serovalBodySchema.parse(JSON.parse(postData));

  // A number node of the encoding, as the node of `position` shows.
  if (!setProperty(body.t, key, { t: 0, s: value })) {
    throw new Error(`The learned request has no ${key}: ${postData}`);
  }

  return JSON.stringify(body);
}

/** The learned request with a distance in its view that no filter admits: what a forged client sends. */
function withForgedDistance(postData: string): string {
  return withNumberProperty(postData, "distanceKm", 999_999);
}

When(
  /^(?:a|o) (\p{L}+) envia ao assistente diretamente ao servidor um pedido com a distância 999999 na vista$/u,
  async ({ browser, request }, name) => {
    const actor = await actorFor(browser, name);

    sendMessageRequest ??= await learnSendMessageRequest(browser, request);

    const response = await actor.context.request.post(sendMessageRequest.url, {
      headers: { ...sendMessageRequest.headers, origin: ORIGIN },
      data: withForgedDistance(sendMessageRequest.postData),
      maxRedirects: 0,
    });

    recordRefusalStatus(response.status(), response.headers()["cache-control"]);
    await response.dispose();
  },
);

// Observations

Then(
  /^(?:a|o) (\p{L}+) vê o aviso do assistente «([^»]+)»$/u,
  async ({ browser }, name, notice) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    await expect(panel.getByRole("alert")).toHaveText(notice, SHOW);
  },
);

Then(/^a resposta do servidor não pode ficar em cache$/, async ({}) => {
  expect(lastRefusalCacheControl()).toContain("no-store");
});

Then(/^a conversa no painel do assistente continua vazia$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");
  const panel = page.getByRole("region", { name: "Assistente" });

  await expect(panel.locator("[data-turn-position]")).toHaveCount(0);
});

Then(
  /^(?:a|o) (\p{L}+) vê no painel do assistente o seu pedido «([^»]+)»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    await expect(panel.getByRole("log", { name: "Conversa" })).toContainText(text, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê «Conversa resumida» no painel do assistente depois do pedido «([^»]+)»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });
    const turn = panel.locator("[data-turn-position]", { hasText: text });

    await expect(turn.locator("xpath=following-sibling::*[1]")).toHaveText(
      "Conversa resumida",
      SHOW,
    );
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê os passos executados antes do texto da resposta do assistente$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });
    const steps = panel.getByRole("list", { name: "Passos dados" }).first();

    await expect(steps).toBeVisible(SHOW);
    await expect(steps).toContainText("Pesquisar lotes", SHOW);

    // Steps appear before the reply text in DOM order inside the assistant reply bubble.
    const ordered = await steps.evaluate((element) => {
      const sibling = element.nextElementSibling;

      return sibling !== null && (sibling.textContent?.trim().length ?? 0) > 0;
    });

    expect(ordered).toBe(true);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê na resposta do assistente «([^»]+)» e «([^»]+)»$/u,
  async ({ browser }, name, first, second) => {
    const { page } = await actorFor(browser, name);

    const log = page.getByRole("region", { name: "Assistente" }).getByRole("log", {
      name: "Conversa",
    });

    await expect(log).toContainText(first, SHOW);
    await expect(log).toContainText(second, SHOW);
  },
);

Then(
  /^(?:a|o) (\p{L}+) vê «a trabalhar…» no painel do assistente com o envio desativado$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    await expect(panel.getByRole("status")).toHaveText("a trabalhar…", SHOW);
    await expect(panel.getByRole("button", { name: "Enviar" })).toBeDisabled();
    await expect(panel.getByLabel("Mensagem")).toBeDisabled();
  },
);

Then(/^(?:a|o) (\p{L}+) vê o envio ao assistente desativado$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);
  const panel = page.getByRole("region", { name: "Assistente" });

  await expect(panel.getByRole("button", { name: "Enviar" })).toBeDisabled();
});

Then(
  /^assim que a conversa chega, (?:a|o) (\p{L}+) pode enviar um pedido ao assistente$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    releaseHeldRequest?.();
    releaseHeldRequest = undefined;

    await expect(panel.getByRole("button", { name: "Enviar" })).toBeEnabled(SHOW);
  },
);

Then(
  /^assim que a resposta chega, (?:a|o) (\p{L}+) vê a resposta do assistente$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const panel = page.getByRole("region", { name: "Assistente" });

    releaseHeldRequest?.();
    releaseHeldRequest = undefined;

    const steps = panel.getByRole("list", { name: "Passos dados" });

    await expect(steps).toBeVisible(SHOW);
    // The reply text follows the step list in the assistant's bubble.
    await expect(steps.locator("xpath=following-sibling::div[1]")).toHaveText(/\S/, SHOW);
    await expect(panel.getByRole("button", { name: "Enviar" })).toBeEnabled(SHOW);
  },
);
