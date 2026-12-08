import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { defaultSearch } from "../../../src/shared/modules/discovery/discovery.js";
import { actorFor } from "./support/actors.js";
import { database } from "./support/database.js";

// The browser bindings of features/assistant/send-context-to-the-assistant.feature (the scenarios
// without @backend): what the person sends from the page, and what the conversation shows.

const SHOW = { timeout: 30_000 };

const { Given, When, Then } = createBdd();

function loteName(numero: string, titulo: string) {
  return `Lote ${numero} de «${titulo}»`;
}

function loteRow(page: Page, numero: string, titulo: string) {
  return page.getByRole("row", { name: loteName(numero, titulo), exact: true });
}

function assistantPanel(page: Page) {
  return page.getByRole("region", { name: "Assistente" });
}

function conversation(page: Page) {
  return assistantPanel(page).getByRole("log", { name: "Conversa" });
}

function commentBox(page: Page) {
  return page.getByRole("dialog");
}

function contextList(page: Page) {
  return page.getByRole("region", { name: "Contexto por enviar" });
}

function unsentItems(page: Page) {
  return contextList(page).locator("li[data-context-item-id]");
}

/** The lotes a sentence names, as `[numero, titulo]`, in the order the sentence gives them. */
function lotesNamed(text: string) {
  return [...text.matchAll(/lote (\d+) de «([^»]+)»/g)].map(
    ([, numero, titulo]) => [numero!, titulo!] as const,
  );
}

/** The ids of the lotes a sentence names, in the database, by concurso title and lote number. */
async function loteIdsNamed(lotes: readonly (readonly [string, string])[]) {
  const ids: string[] = [];

  for (const [numero, titulo] of lotes) {
    const { rows } = await database().query<{ id: string }>(
      `SELECT lote.id FROM lote JOIN concurso ON concurso.id = lote.concurso_id
       WHERE concurso.titulo = $1 AND lote.numero = $2`,
      [titulo, Number(numero)],
    );

    ids.push(rows[0]!.id);
  }

  return ids;
}

/** Ana's conversation in the company, created when she has none, and the next position in it. */
export async function conversationOf(person: string) {
  const { rows: users } = await database().query<{ id: string }>(
    'SELECT id FROM "user" WHERE name = $1',
    [person],
  );

  const { rows: companies } = await database().query<{ id: string }>("SELECT id FROM company");
  const ownerUserId = users[0]!.id;
  const companyId = companies[0]!.id;

  const { rows: existing } = await database().query<{ id: string }>(
    "SELECT id FROM conversation WHERE owner_user_id = $1",
    [ownerUserId],
  );

  const conversationId = existing[0]?.id ?? randomUUID();

  if (existing.length === 0) {
    await database().query(
      "INSERT INTO conversation (id, company_id, owner_user_id) VALUES ($1, $2, $3)",
      [conversationId, companyId, ownerUserId],
    );
  }

  const { rows: last } = await database().query<{ position: number }>(
    "SELECT COALESCE(MAX(position), 0) AS position FROM conversation_message WHERE conversation_id = $1",
    [conversationId],
  );

  return { companyId, ownerUserId, conversationId, nextPosition: last[0]!.position + 1 };
}

/** A comment's text and lotes, stored as the person's own, unsent or sent with a message. */
export async function storeComment(
  person: string,
  text: string,
  lotes: readonly (readonly [string, string])[],
  sentWith?: string,
) {
  const { companyId, ownerUserId } = await conversationOf(person);
  const itemId = randomUUID();

  await database().query(
    `INSERT INTO context_item (id, company_id, owner_user_id, kind, author, text, sent_with_message_id)
     VALUES ($1, $2, $3, 'comment', 'person', $4, $5)`,
    [itemId, companyId, ownerUserId, text, sentWith ?? null],
  );

  for (const loteId of await loteIdsNamed(lotes)) {
    await database().query("INSERT INTO context_item_target (item_id, lote_id) VALUES ($1, $2)", [
      itemId,
      loteId,
    ]);
  }

  return itemId;
}

/** A comment message of Ana's, sent on its own: a conversation message holding the comment. */
async function sendCommentMessage(
  person: string,
  text: string,
  lotes: readonly (readonly [string, string])[],
) {
  const { conversationId, nextPosition } = await conversationOf(person);
  const messageId = randomUUID();

  await database().query(
    `INSERT INTO conversation_message (id, conversation_id, position, kind, text, view_at_send, turn_input)
     VALUES ($1, $2, $3, 'comment', $4, $5::jsonb, '')`,
    [messageId, conversationId, nextPosition, text, JSON.stringify(defaultSearch)],
  );

  await storeComment(person, text, lotes, messageId);
}

export async function reloadWithItems(page: Page) {
  await page.reload();
  await expect(assistantPanel(page)).toBeVisible(SHOW);
}

// Preconditions

Given(
  /^que (?:a|o) (\p{L}+) tem (\d+) comentários e (\d+) citação por enviar$/u,
  async ({ browser }, name, comments, citations) => {
    const { page } = await actorFor(browser, name);

    for (let index = 1; index <= Number(comments); index += 1) {
      await storeComment(name, `Comentário ${index} por enviar`, [
        ["1", "Escola Básica de Marrazes"],
      ]);
    }

    // A citation names the current anúncio of its concurso; the Given gives the concurso one, as the citation binding does.
    const { rows: concursos } = await database().query<{ id: string }>(
      "SELECT id FROM concurso WHERE titulo = $1",
      ["Escola Básica de Marrazes"],
    );

    const concurso = concursos[0]!.id;

    await database().query(
      `INSERT INTO anuncio (id, concurso_id, fonte, identificacao, numero, publication_date,
                          link, alters_anuncio_id, motivo, descricao_alteracoes, is_current)
     SELECT $1, $2, 'dr', $3, '1001/2026', '2026-12-02', null, null, null, null, true
     WHERE NOT EXISTS (SELECT 1 FROM anuncio WHERE concurso_id = $2 AND is_current)`,
      [randomUUID(), concurso, "Escola Básica de Marrazes#1001/2026"],
    );

    const { rows: anuncios } = await database().query<{ id: string }>(
      "SELECT id FROM anuncio WHERE concurso_id = $1 AND is_current",
      [concurso],
    );

    const { companyId, ownerUserId } = await conversationOf(name);

    for (let index = 1; index <= Number(citations); index += 1) {
      await database().query(
        `INSERT INTO context_item (id, company_id, owner_user_id, kind, author, text,
         concurso_id, anuncio_id, field, excerpt)
       VALUES ($1, $2, $3, 'citation', 'person', '', $4, $5, 'entidade', 'Município de Leiria')`,
        [randomUUID(), companyId, ownerUserId, concurso, anuncios[0]!.id],
      );
    }

    await reloadWithItems(page);
  },
);

Given(
  /^que (?:a|o) (\p{L}+) tem o comentário «([^»]+)» por enviar sobre (o lote .+)$/u,
  async ({ browser }, name, text, lotes) => {
    const { page } = await actorFor(browser, name);

    await storeComment(name, text, lotesNamed(lotes));
    await reloadWithItems(page);
  },
);

Given(
  /^que (?:a|o) (\p{L}+) enviou o comentário «([^»]+)» sobre (o lote .+)$/u,
  async ({ browser }, name, text, lotes) => {
    const { page } = await actorFor(browser, name);

    await sendCommentMessage(name, text, lotesNamed(lotes));
    await reloadWithItems(page);
  },
);

Given(
  /^a seleção de lotes atual tem o lote (\d+) de «([^»]+)»$/,
  async ({ browser }, numero, titulo) => {
    const page = (await actorFor(browser, "Ana")).page;

    await loteRow(page, numero, titulo).click();
  },
);

Given(
  /^(?:a|o) (\p{L}+) clicou no lote (\d+) de «([^»]+)» e fez Ctrl\+clique no lote (\d+) de «([^»]+)»$/u,
  async ({ browser }, name, numero, titulo, outroNumero, outroTitulo) => {
    const { page } = await actorFor(browser, name);

    await loteRow(page, numero!, titulo!).click();
    await loteRow(page, outroNumero!, outroTitulo!).click({ modifiers: ["Control"] });
  },
);

// Actions

When(
  /^(?:a|o) (\p{L}+) escreve «([^»]+)», marca «Enviar ao assistente» e clica em «Guardar»$/u,
  async ({ browser }, name, text) => {
    const { page } = await actorFor(browser, name);

    await commentBox(page).getByRole("textbox", { name: "Texto do comentário" }).fill(text);
    await commentBox(page).getByRole("checkbox", { name: "Enviar ao assistente" }).check();
    await commentBox(page).getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(commentBox(page)).toHaveCount(0, SHOW);
  },
);

When(/^(?:a|o) (\p{L}+) clica na mensagem «([^»]+)»$/u, async ({ browser }, name, label) => {
  const { page } = await actorFor(browser, name);

  // The bubble's name is its label, then its text: the label alone matches the bubble.
  await conversation(page).getByRole("button", { name: label }).click();
});

// Assertions

Then(/^a caixa do comentário tem «Enviar ao assistente» desmarcada$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(
    commentBox(page).getByRole("checkbox", { name: "Enviar ao assistente" }),
  ).not.toBeChecked(SHOW);
});

Then(
  /^a conversa mostra a mensagem «([^»]+)» com o texto «([^»]+)»$/,
  async ({ browser }, label, text) => {
    const { page } = await actorFor(browser, "Ana");

    // The bubble's accessible name: its label, a space, then its text.
    await expect(
      conversation(page).getByRole("button", { name: `${label} ${text}`, exact: true }),
    ).toBeVisible(SHOW);
    await expect(conversation(page)).toContainText(text, SHOW);
  },
);

Then(/^o comentário «([^»]+)» continua por enviar$/, async ({ browser }, text) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(unsentItems(page).filter({ hasText: text })).toHaveCount(1, SHOW);
});

Then(
  /^a Ana vê no painel do assistente o pedido com os (\d+) comentários e a citação$/,
  async ({ browser }, comments) => {
    const { page } = await actorFor(browser, "Ana");
    const attached = conversation(page).locator("[data-sent-with-request] [data-sent-item]");

    await expect(attached).toHaveCount(Number(comments) + 1, SHOW);
    await expect(attached.filter({ hasText: "Município de Leiria" })).toHaveCount(1, SHOW);
  },
);

Then(/^o contexto por enviar fica vazio$/, async ({ browser }) => {
  const { page } = await actorFor(browser, "Ana");

  await expect(unsentItems(page)).toHaveCount(0, SHOW);
});

Then(
  /^a página mostra o comentário «([^»]+)» com os lotes «([^»]+)» e «([^»]+)»$/,
  async ({ browser }, text, first, second) => {
    const { page } = await actorFor(browser, "Ana");
    const viewer = page.getByRole("dialog", { name: "Comentário enviado" });

    await expect(viewer).toContainText(text, SHOW);
    await expect(viewer).toContainText(first, SHOW);
    await expect(viewer).toContainText(second, SHOW);
  },
);

Then(
  /^a seleção de lotes continua só com o lote (\d+) de «([^»]+)»$/,
  async ({ browser }, numero, titulo) => {
    const { page } = await actorFor(browser, "Ana");

    await expect(loteRow(page, numero, titulo)).toHaveAttribute("aria-selected", "true", SHOW);
    await expect(page.getByRole("row", { selected: true })).toHaveCount(1, SHOW);
  },
);

Then(
  /^a mensagem do comentário enviado não oferece «Editar» nem «Apagar»$/,
  async ({ browser }) => {
    const { page } = await actorFor(browser, "Ana");
    const message = conversation(page).locator("[data-comment-message]");

    const turn = conversation(page)
      .locator("[data-turn-position]")
      .filter({ has: page.locator("[data-comment-message]") });

    // The turn holding the comment exists first, so the absence checks below cannot pass on an empty page.
    await expect(turn).toHaveCount(1, SHOW);
    await expect(turn.getByRole("button", { name: "Editar" })).toHaveCount(0);
    await expect(turn.getByRole("button", { name: "Apagar" })).toHaveCount(0);
    await expect(turn.getByRole("button", { name: "…" })).toHaveCount(0);

    await message.click();

    const viewer = page.getByRole("dialog", { name: "Comentário enviado" });

    await expect(viewer).toBeVisible(SHOW);
    await expect(viewer.getByRole("button", { name: "Editar" })).toHaveCount(0);
    await expect(viewer.getByRole("button", { name: "Apagar" })).toHaveCount(0);
    await expect(viewer.getByRole("button", { name: "…" })).toHaveCount(0);
  },
);
