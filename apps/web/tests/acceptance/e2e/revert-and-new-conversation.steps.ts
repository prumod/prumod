import { showLotes } from "./support/groups.js";
import { randomUUID } from "node:crypto";
import {
  expect,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { defaultSearch } from "../../../src/shared/modules/discovery/discovery.js";
import {
  releaseHeldAssistantRequest,
  withLearnerPage,
  withNumberProperty,
} from "./assistant.steps.js";
import { captureNextWrite, type LearnedRequest } from "./assistant-data-changes.steps.js";
import {
  conversationOf,
  reloadWithItems,
  storeComment,
} from "./send-context-to-the-assistant.steps.js";
import { actorFor, ORIGIN } from "./support/actors.js";
import { database } from "./support/database.js";
import { recordRefusalStatus, resetRefusalStatus } from "./support/refusal.js";

// The browser bindings of features/assistant/revert-and-new-conversation.feature (the scenarios
// without @backend): the «Reverter» of a message, «Nova conversa», and what the panel shows after.

const SHOW = { timeout: 30_000 };

const ESCOLA = "Escola Básica de Marrazes";
const PAVILHAO = "Pavilhão Desportivo";

const { Before, Given, When, Then } = createBdd();

/** The comment Ana wrote and has not sent, until the step that sends it with its message. */
let storedComment: { readonly itemId: string; readonly text: string } | undefined;

Before(() => {
  storedComment = undefined;
  resetRefusalStatus();
});

function panelOf(page: Page) {
  return page.getByRole("region", { name: "Assistente" });
}

function conversation(page: Page) {
  return panelOf(page).getByRole("log", { name: "Conversa" });
}

/** The turns of the conversation: one per message, in the order the panel shows them. */
function turnsOf(page: Page) {
  return panelOf(page).locator("[data-turn-position]");
}

function turnWith(page: Page, text: string) {
  return turnsOf(page).filter({ hasText: text });
}

function loteRow(page: Page, numero: string, titulo: string) {
  return page.getByRole("row", { name: `Lote ${numero} de «${titulo}»`, exact: true });
}

function unsentItems(page: Page) {
  return page
    .getByRole("region", { name: "Contexto por enviar" })
    .locator("li[data-context-item-id]");
}

function distanceSlider(page: Page) {
  return page.getByRole("slider", { name: /Distância até/ });
}

function buttonsNamed(scope: Locator, name: string) {
  return scope.getByRole("button", { name, exact: true }).all();
}

const EXTERNAL_ORIGIN = "https://origem-externa.exemplo";

const QUESTION = "o que há hoje até 30 km?";

// The calls a person makes from the page, each learned once, then sent again to the server.
let learnedRevert: LearnedRequest | undefined;
let learnedNewConversation: LearnedRequest | undefined;

/**
 * Learns the call that `act` makes from the page of a learner with one message in the conversation,
 * then drops the learner's rows, so the learner leaves nothing behind.
 */
function learnFromOneMessage(
  browser: Browser,
  request: APIRequestContext,
  act: (page: Page) => Promise<void>,
) {
  return withLearnerPage(browser, request, async (page) => {
    const panel = panelOf(page);

    await panel.getByLabel("Mensagem").fill(QUESTION);
    await panel.getByRole("button", { name: "Enviar" }).click();
    await expect(panel.getByRole("list", { name: "Passos dados" })).toBeVisible(SHOW);

    const found = await captureNextWrite(page, () => act(page));

    await database().query("DELETE FROM conversation WHERE owner_user_id = $1", [
      "user-assistant-learner",
    ]);
    await database().query("DELETE FROM assistant_usage WHERE user_id = $1", [
      "user-assistant-learner",
    ]);

    return found;
  });
}

function learnRevert(browser: Browser, request: APIRequestContext) {
  return learnFromOneMessage(browser, request, async (page) => {
    await turnWith(page, QUESTION).getByRole("button", { name: "Reverter", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Reverter conversa", exact: true })
      .click();
  });
}

function learnNewConversation(browser: Browser, request: APIRequestContext) {
  return learnFromOneMessage(browser, request, async (page) => {
    await panelOf(page).getByRole("button", { name: "Nova conversa", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Nova conversa", exact: true })
      .click();
  });
}

/** Sends a learned call with the session of `name` and the given origin, and records the refusal. */
async function sendDirectly(
  browser: Browser,
  name: string,
  known: LearnedRequest,
  postData: string,
  origin: string,
) {
  const { context } = await actorFor(browser, name);

  const response = await context.request.post(known.url, {
    headers: { ...known.headers, origin },
    data: postData,
    maxRedirects: 0,
  });

  recordRefusalStatus(response.status(), response.headers()["cache-control"]);
  await response.dispose();
}

// Preconditions

Given(
  /^(?:a|o) (\p{L}+) comentou a Escola e o Pavilhão com «([^»]+)»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    const itemId = await storeComment(name, text, [
      ["1", ESCOLA],
      ["1", PAVILHAO],
    ]);

    storedComment = { itemId, text };
    await reloadWithItems(page);
  },
);

Given(
  /^(?:a|o) (\p{L}+) enviou esse comentário ao assistente com a opção «Enviar ao assistente» marcada$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const comment = storedComment;

    if (comment === undefined) throw new Error("The comment was not written before it is sent.");

    // The comment is sent as its own message, and the item goes with that message, as the box does.
    const { conversationId, nextPosition } = await conversationOf(name);
    const messageId = randomUUID();

    await database().query(
      `INSERT INTO conversation_message (id, conversation_id, position, kind, text, view_at_send, turn_input)
       VALUES ($1, $2, $3, 'comment', $4, $5::jsonb, '')`,
      [messageId, conversationId, nextPosition, comment.text, JSON.stringify(defaultSearch)],
    );

    await database().query("UPDATE context_item SET sent_with_message_id = $1 WHERE id = $2", [
      messageId,
      comment.itemId,
    ]);

    await reloadWithItems(page);
  },
);

Given(
  /^que a conversa d(?:a|o) (\p{L}+) com o assistente já tem o pedido «([^»]+)»$/u,
  async ({}, name, text) => {
    const { conversationId, nextPosition } = await conversationOf(name);

    await database().query(
      `INSERT INTO conversation_message (id, conversation_id, position, kind, text, view_at_send, turn_input)
       VALUES ($1, $2, $3, 'request', $4, $5::jsonb, '')`,
      [randomUUID(), conversationId, nextPosition, text, JSON.stringify(defaultSearch)],
    );
  },
);

// Actions

When(
  /^(?:a|o) (\p{L}+) carrega em «Reverter» no pedido «([^»]+)»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await turnWith(page, text).getByRole("button", { name: "Reverter", exact: true }).click();
  },
);

When(
  /^(?:a|o) (\p{L}+) carrega em «Reverter» na mensagem «([^»]+)»$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);

    await turnWith(page, label).getByRole("button", { name: "Reverter", exact: true }).click();
  },
);

When(
  /^(?:a|o) (\p{L}+) carrega em «(Cancelar|Reverter conversa)»$/u,
  async ({ browser }, name, label) => {
    const { page } = await actorFor(browser, name);

    await page.getByRole("alertdialog").getByRole("button", { name: label, exact: true }).click();
  },
);

When(/^(?:a|o) (\p{L}+) carrega em «Nova conversa»$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await panelOf(page).getByRole("button", { name: "Nova conversa", exact: true }).click();
});

When(/^(?:a|o) (\p{L}+) carrega em «Nova conversa» na confirmação$/u, async ({ browser }, name) => {
  const { page } = await actorFor(browser, name);

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Nova conversa", exact: true })
    .click();
});

When(/^(?:a|o) (\p{L}+) envia o pedido «([^»]+)»$/u, async ({ browser }, name, text) => {
  const { page } = await actorFor(browser, name);

  await panelOf(page).getByLabel("Mensagem").fill(text);
  await panelOf(page).getByRole("button", { name: "Enviar" }).click();
});

// The person's own calls, sent again to the server with another session, origin or position.

When(
  /^(?:a|o) (\p{L}+) reverte a conversa até (?:ao pedido|à posição) (\d+) diretamente ao servidor( com origem externa)?$/u,
  async ({ browser, request }, name, position, external) => {
    const known = learnedRevert ?? (learnedRevert = await learnRevert(browser, request));

    await sendDirectly(
      browser,
      name,
      known,
      withNumberProperty(known.postData, "position", Number(position)),
      external ? EXTERNAL_ORIGIN : ORIGIN,
    );
  },
);

When(
  /^(?:a|o) (\p{L}+) inicia uma nova conversa diretamente ao servidor( com origem externa)?$/u,
  async ({ browser, request }, name, external) => {
    const known =
      learnedNewConversation ??
      (learnedNewConversation = await learnNewConversation(browser, request));

    await sendDirectly(browser, name, known, known.postData, external ? EXTERNAL_ORIGIN : ORIGIN);
  },
);

// Observations

Then(
  /^a conversa d(?:a|o) (\p{L}+) continua com (\d+) (?:mensagem|mensagens)$/u,
  async ({}, name, count) => {
    // The database, not the panel: a refused call must leave the rows as they were.
    const { rows } = await database().query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM conversation_message message
         JOIN conversation ON conversation.id = message.conversation_id
         JOIN "user" ON "user".id = conversation.owner_user_id
        WHERE "user".name = $1`,
      [name],
    );

    expect(rows[0]?.count).toBe(Number(count));
  },
);

Then(/^o campo do pedido está vazio$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(panelOf(page).getByLabel("Mensagem")).toHaveValue("", SHOW);
});

Then(/^o campo do pedido tem o texto «([^»]+)»$/, async ({ browser }, text) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(panelOf(page).getByLabel("Mensagem")).toHaveValue(text, SHOW);
});

Then(/^o painel do assistente mostra o pedido «([^»]+)»$/, async ({ browser }, text) => {
  const { page } = await actorFor(browser, "Ana");
  const turns = turnsOf(page);

  await expect(turns).toHaveCount(1, SHOW);
  await expect(turns.nth(0)).toContainText(text);
});

Then(
  /^o painel do assistente mostra os pedidos «([^»]+)» e «([^»]+)»$/,
  async ({ browser }, first, second) => {
    const { page } = await actorFor(browser, "Ana");
    const turns = turnsOf(page);

    await expect(turns).toHaveCount(2, SHOW);
    await expect(turns.nth(0)).toContainText(first);
    await expect(turns.nth(1)).toContainText(second);
  },
);

Then(/^o painel do assistente mostra só o pedido «([^»]+)»$/, async ({ browser }, text) => {
  const { page } = await actorFor(browser, "Ana");
  const turns = turnsOf(page);

  await expect(turns).toHaveCount(1, SHOW);
  await expect(turns.nth(0)).toContainText(text);
});

Then(
  /^o painel do assistente mostra o pedido «([^»]+)» depois do pedido «([^»]+)»$/,
  async ({ browser }, later, earlier) => {
    const { page } = await actorFor(browser, "Ana");
    const turns = turnsOf(page);

    await expect(turns).toHaveCount(2, SHOW);
    await expect(turns.nth(0)).toContainText(earlier);
    await expect(turns.nth(1)).toContainText(later);
  },
);

Then(/^o painel do assistente não mostra nenhum pedido$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(turnsOf(page)).toHaveCount(0, SHOW);
});

Then(/^o painel do assistente não mostra a mensagem «([^»]+)»$/, async ({ browser }, label) => {
  const { page } = await actorFor(browser, "Ana");

  // The panel is read again first: the conversation is empty once its only message is reverted.
  await expect(turnsOf(page)).toHaveCount(0, SHOW);
  await expect(conversation(page)).not.toContainText(label);
});

Then(/^o painel do assistente volta a mostrar os pedidos sugeridos$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(panelOf(page).getByRole("group", { name: "Pedidos sugeridos" })).toBeVisible(SHOW);
});

Then(/^o painel do assistente não mostra «Conversa resumida»$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(panelOf(page).getByText("Conversa resumida", { exact: true })).toHaveCount(0, SHOW);
});

Then(
  /^o painel do assistente mostra «Conversa resumida» depois do pedido «([^»]+)»$/,
  async ({ browser }, text) => {
    const { page } = await actorFor(browser, "Ana");

    await expect(turnWith(page, text).locator("xpath=following-sibling::*[1]")).toHaveText(
      "Conversa resumida",
      SHOW,
    );
  },
);

Then(
  /^o painel do assistente continua a mostrar o pedido «([^»]+)» e a resposta do assistente$/,
  async ({ browser }, text) => {
    const { page } = await actorFor(browser, "Ana");
    const turn = turnWith(page, text);

    await expect(turn).toHaveCount(1, SHOW);
    await expect(turn.locator("xpath=.//div[contains(@class, 'rounded-bl')]")).toHaveText(
      /\S/,
      SHOW,
    );
  },
);

Then(/^o comentário «([^»]+)» está no contexto por enviar$/, async ({ browser }, text) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(unsentItems(page).filter({ hasText: text })).toHaveCount(1, SHOW);
});

Then(/^a Escola e o Pavilhão continuam com a marca de comentado$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  for (const titulo of [ESCOLA, PAVILHAO]) {
    await showLotes(page, titulo);
    await expect(loteRow(page, "1", titulo).getByRole("img", { name: "Comentado" })).toHaveCount(
      1,
      SHOW,
    );
  }
});

Then(/^a tabela continua filtrada até (\d+) km$/, async ({ browser }, km) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(distanceSlider(page)).toHaveValue(String(km), SHOW);
});

Then(
  /^(?:a|o) (\p{L}+) vê «a trabalhar…» no painel do assistente com «Reverter» e «Nova conversa» desativados$/u,
  async ({ browser }, name) => {
    const { page } = await actorFor(browser, name);
    const panel = panelOf(page);
    const reverts = await buttonsNamed(panel, "Reverter");

    await expect(panel.getByRole("status")).toHaveText("a trabalhar…", SHOW);
    await expect(panel.getByRole("button", { name: "Nova conversa", exact: true })).toBeDisabled();
    expect(reverts.length).toBeGreaterThan(0);

    for (const revert of reverts) await expect(revert).toBeDisabled();
  },
);

Then(
  /^assim que a resposta chega, «Reverter» e «Nova conversa» ficam ativos$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");
    const panel = panelOf(page);

    releaseHeldAssistantRequest();

    await expect(turnsOf(page)).toHaveCount(2, SHOW);
    await expect(panel.getByRole("button", { name: "Nova conversa", exact: true })).toBeEnabled(
      SHOW,
    );

    for (const revert of await buttonsNamed(panel, "Reverter")) {
      await expect(revert).toBeEnabled(SHOW);
    }
  },
);
