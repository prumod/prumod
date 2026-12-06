import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";
import { defaultSearch } from "../../../../../../shared/modules/discovery/discovery.js";
import type {
  ConversationRepository,
  SaveConfirmationRecord,
  SaveTurnRecord,
} from "./conversation.repository.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import { InMemoryConversationRepositorySpy } from "./InMemoryConversationRepositorySpy.js";
import { DrizzleConversationRepository } from "./DrizzleConversationRepository.server.js";

// Shared contract test for both ConversationRepository adapters (design «Seams», A28, A3, R3):
// runs against InMemoryConversationRepositorySpy and DrizzleConversationRepository as cairn_web.

interface ConversationFixture {
  companyA: string;
  companyB: string;
  userA: string;
  userB: string;
  repository(): ConversationRepository;
  reset(): Promise<void>;
  removeUser(userId: string): Promise<void>;
  /** The database requests the callback makes; only an adapter that reaches a network has them. */
  countRequests?<T>(work: () => Promise<T>): Promise<number>;
  /** Makes a message's stored model messages unreadable, so a read that parses them fails. */
  corruptModelMessagesOf?(messageId: string): Promise<void>;
  /** Puts a message's data changes back to waiting for the person, as a later turn would not leave them. */
  reopenPendingStepsOf(messageId: string): Promise<void>;
  close(): Promise<void>;
}

function createInMemoryFixture(): ConversationFixture {
  let repo = new InMemoryConversationRepositorySpy();

  return {
    companyA: randomUUID(),
    companyB: randomUUID(),
    userA: "user-ana",
    userB: "user-bruno",
    repository() {
      return repo;
    },
    async reset() {
      repo = new InMemoryConversationRepositorySpy();
    },
    async removeUser(userId) {
      repo.anonymizeOwner(userId);
    },
    async reopenPendingStepsOf(messageId) {
      repo.reopenPendingSteps(messageId);
    },
    async close() {},
  };
}

async function createDrizzleFixture(): Promise<ConversationFixture> {
  const database: DisposableDatabase = await createDisposableDatabase();
  const webDb = createDb({ DATABASE_URL: database.urlAs("cairn_web") });
  const repo = new DrizzleConversationRepository(webDb);
  const companyA = randomUUID();
  const companyB = randomUUID();
  const userA = "user-ana";
  const userB = "user-bruno";

  async function seed() {
    await database.admin.query(
      'TRUNCATE TABLE assistant_step, assistant_run, conversation_message, conversation, assistant_usage, company_alvara, company, session, account, verification, user_access, "user" RESTART IDENTITY CASCADE',
    );
    await database.admin.query(
      `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
       VALUES
         ($1, 'Empresa A', 'Rua A', 'Leiria', 39.7436, -8.8071, 50),
         ($2, 'Empresa B', 'Rua B', 'Faro', 37.0194, -7.9304, 40)`,
      [companyA, companyB],
    );
    await database.admin.query(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES
         ($1, 'Ana', 'ana@exemplo.test', true),
         ($2, 'Bruno', 'bruno@exemplo.test', true)`,
      [userA, userB],
    );
  }

  await seed();

  return {
    companyA,
    companyB,
    userA,
    userB,
    repository() {
      return repo;
    },
    reset: seed,
    async removeUser(userId) {
      await database.admin.query('DELETE FROM "user" WHERE id = $1', [userId]);
    },
    async countRequests(work) {
      const fetched = vi.spyOn(globalThis, "fetch");

      try {
        await work();

        return fetched.mock.calls.length;
      } finally {
        fetched.mockRestore();
      }
    },
    async reopenPendingStepsOf(messageId) {
      await database.admin.query(
        `UPDATE assistant_step SET confirmation = 'pending', outcome = 'awaitingConfirmation'
          WHERE kind = 'data' AND run_id IN (SELECT id FROM assistant_run WHERE message_id = $1)`,
        [messageId],
      );
    },
    async corruptModelMessagesOf(messageId) {
      await database.admin.query(
        `UPDATE assistant_run SET model_messages = '"not a list of messages"' WHERE message_id = $1`,
        [messageId],
      );
    },
    close: () => database.close(),
  };
}

function sampleTurn(
  companyId: string,
  ownerUserId: string,
  conversationId: string,
  position: number,
  createConversation: boolean,
  usageDay = "2026-12-02",
): SaveTurnRecord {
  const now = new Date("2026-12-02T10:00:00Z");

  return {
    companyId,
    ownerUserId,
    conversationId,
    createConversation,
    message: {
      id: randomUUID(),
      position,
      kind: "request",
      text: `Pedido ${position}`,
      viewAtSend: defaultSearch,
      turnInput: `Bloco + Pedido ${position}`,
      createdAt: now,
    },
    run: {
      id: randomUUID(),
      position: 1,
      modelMessages: [{ role: "assistant", content: `Resposta ${position}` }],
      outcome: "completed",
      reply: `Resposta ${position}`,
      createdAt: now,
    },
    steps: [
      {
        id: randomUUID(),
        position: 1,
        action: "searchLotes",
        kind: "read",
        input: { distanceKm: 30 },
        outcome: "applied",
        effect: "Pesquisar lotes (até 30 km) → 2 concursos (2 lotes)",
      },
    ],
    usageDay,
    // The claim of a request sent at 10:00.
    claimUntil: new Date("2026-12-02T10:03:00Z"),
  };
}

/** A turn whose one step is a data change waiting for the person's answer. */
function pendingTurn(companyId: string, ownerUserId: string, conversationId: string, position = 1) {
  const turn = sampleTurn(companyId, ownerUserId, conversationId, position, position === 1);

  return {
    ...turn,
    run: { ...turn.run, outcome: "awaitingConfirmation" as const },
    steps: [
      {
        id: randomUUID(),
        position: 1,
        action: "updateCompanyProfile",
        kind: "data" as const,
        input: { name: "Prumod Leiria" },
        outcome: "awaitingConfirmation" as const,
        effect: "Vai mudar o nome.",
        confirmation: "pending" as const,
        dataChanges: [],
      },
    ],
  };
}

/** The person's confirmation of the turn's pending step, as the use case stores it. */
function confirmationOf(
  turn: ReturnType<typeof pendingTurn>,
  as: { companyId: string; ownerUserId: string },
  runPosition = 2,
): SaveConfirmationRecord {
  return {
    ...as,
    messageId: turn.message.id,
    answered: turn.steps.map((step) => ({
      stepId: step.id,
      confirmation: "confirmed" as const,
      outcome: "applied" as const,
      effect: "Nome mudado.",
      dataChanges: [],
    })),
    run: {
      id: randomUUID(),
      position: runPosition,
      modelMessages: [{ role: "assistant", content: "Feito." }],
      outcome: "completed",
      reply: "Feito.",
      createdAt: new Date("2026-12-02T10:01:00Z"),
    },
    steps: [],
  };
}

function describeContract(name: string, createFixture: () => Promise<ConversationFixture>) {
  describe(name, () => {
    let fixture: ConversationFixture;

    beforeAll(async () => {
      fixture = await createFixture();
    });

    beforeEach(async () => {
      await fixture.reset();
    });

    afterAll(async () => {
      await fixture?.close();
    });

    it("starts empty and stores a turn atomically with steps and daily usage", async () => {
      const repo = fixture.repository();
      const empty = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      // state verification
      expect(empty.conversationId).toBeNull();
      expect(empty.messages).toEqual([]);
      expect(empty.nextPosition).toBe(1);
      expect(empty.usage.requests).toBe(0);

      const conversationId = randomUUID();

      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true));

      const loaded = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(loaded.conversationId).toBe(conversationId);
      expect(loaded.nextPosition).toBe(2);
      expect(loaded.usage.requests).toBe(1);
      expect(loaded.messages).toHaveLength(1);
      expect(loaded.messages[0]?.text).toBe("Pedido 1");
      expect(loaded.messages[0]?.runs[0]?.reply).toBe("Resposta 1");
      expect(loaded.messages[0]?.runs[0]?.steps).toHaveLength(1);
      expect(loaded.messages[0]?.runs[0]?.steps[0]?.action).toBe("searchLotes");
    });

    it("stores a confirmation: the answered step, and the run that continues the message", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());

      await repo.saveTurn(turn);

      const saved = await repo.saveConfirmation(
        confirmationOf(turn, { companyId: fixture.companyA, ownerUserId: fixture.userA }),
      );

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // state verification
      expect(saved.isOk).toBe(true);
      expect(message?.runs.map((run) => run.reply)).toEqual(["Resposta 1", "Feito."]);
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "confirmed",
        outcome: "applied",
        effect: "Nome mudado.",
      });
    });

    it("rejects a confirmation at a run position the message already has", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());

      await repo.saveTurn(turn);

      const conflict = await repo.saveConfirmation(
        confirmationOf(turn, { companyId: fixture.companyA, ownerUserId: fixture.userA }, 1),
      );

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // result verification
      expect(conflict.isOk ? null : conflict.error).toBeInstanceOf(ConversationPositionConflict);
      // state verification
      expect(message?.runs).toHaveLength(1);
      expect(message?.runs[0]?.steps[0]?.confirmation).toBe("pending");
    });

    it.each([
      ["another person of the company", "companyA", "userB"],
      ["the person in another company", "companyB", "userA"],
    ] as const)(
      "refuses a confirmation of %s and leaves the conversation as it was",
      async (_name, company, user) => {
        const repo = fixture.repository();
        const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());

        await repo.saveTurn(turn);

        const refused = await repo.saveConfirmation(
          confirmationOf(turn, { companyId: fixture[company], ownerUserId: fixture[user] }),
        );

        const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

        // result verification
        expect(refused.isOk ? null : refused.error).toBeInstanceOf(ConversationPositionConflict);
        // state verification
        expect(message?.runs).toHaveLength(1);
        expect(message?.runs[0]?.steps[0]).toMatchObject({
          confirmation: "pending",
          outcome: "awaitingConfirmation",
        });
      },
    );

    it("answers only the steps of the message it confirms, not those of another message of the person", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();
      const first = pendingTurn(fixture.companyA, fixture.userA, conversationId, 1);
      const second = pendingTurn(fixture.companyA, fixture.userA, conversationId, 2);
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await repo.saveTurn(first);
      await repo.saveTurn(second);
      await fixture.reopenPendingStepsOf(first.message.id);

      // The confirmation is for the second message, but names the first message's step.
      const saved = await repo.saveConfirmation({
        ...confirmationOf(first, as),
        messageId: second.message.id,
      });

      const [firstMessage] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02"))
        .messages;

      // state verification
      expect(saved.isOk).toBe(true);
      expect(firstMessage?.runs[0]?.steps[0]?.confirmation).toBe("pending");
    });

    it("refuses a confirmation for a message that does not exist and leaves the conversation as it was", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());

      await repo.saveTurn(turn);

      const refused = await repo.saveConfirmation({
        ...confirmationOf(turn, { companyId: fixture.companyA, ownerUserId: fixture.userA }),
        messageId: randomUUID(),
      });

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // result verification
      expect(refused.isOk ? null : refused.error).toBeInstanceOf(ConversationPositionConflict);
      // state verification
      expect(message?.runs).toHaveLength(1);
      expect(message?.runs[0]?.steps[0]?.confirmation).toBe("pending");
    });

    it("marks the pending steps of earlier messages «Não confirmada» when a new turn is saved", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();

      await repo.saveTurn(pendingTurn(fixture.companyA, fixture.userA, conversationId, 1));
      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, conversationId, 2, false));

      const [first] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // state verification
      expect(first?.runs[0]?.steps[0]?.confirmation).toBe("naoConfirmada");
    });

    it("scopes conversations strictly by company and owner", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();

      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true));

      const brunoInSameCompany = await repo.load(fixture.companyA, fixture.userB, "2026-12-02");
      const anaInOtherCompany = await repo.load(fixture.companyB, fixture.userA, "2026-12-02");

      // state verification
      expect(brunoInSameCompany.conversationId).toBeNull();
      expect(brunoInSameCompany.messages).toEqual([]);
      expect(anaInOtherCompany.conversationId).toBeNull();
      expect(anaInOtherCompany.messages).toEqual([]);
    });

    it("rejects a duplicate position and rolls back the entire turn without partial writes", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();

      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true));

      // result verification
      const conflict = await repo.saveTurn(
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, false),
      );

      expect(conflict.isOk).toBe(false);

      if (!conflict.isOk) {
        expect(conflict.error).toBeInstanceOf(ConversationPositionConflict);
      }

      // state verification: usage count and messages stay unchanged from the failed batch
      const loaded = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(loaded.messages).toHaveLength(1);
      expect(loaded.nextPosition).toBe(2);
      expect(loaded.usage.requests).toBe(1);
    });

    it("resets daily usage count on a new Lisbon day", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();

      await repo.saveTurn(
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true, "2026-12-02"),
      );

      const nextDayBefore = await repo.load(fixture.companyA, fixture.userA, "2026-12-03");

      // state verification
      expect(nextDayBefore.usage.requests).toBe(0);

      await repo.saveTurn(
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 2, false, "2026-12-03"),
      );

      const nextDayAfter = await repo.load(fixture.companyA, fixture.userA, "2026-12-03");

      expect(nextDayAfter.usage.requests).toBe(1);
    });

    it("lets one request at a time claim a person's conversation until it saves, releases or expires", async () => {
      const repo = fixture.repository();
      const now = new Date("2026-12-02T10:00:00Z");
      const until = new Date("2026-12-02T10:03:00Z");

      const claim = (ownerUserId: string, at: Date) =>
        repo.claimRequest({
          companyId: fixture.companyA,
          ownerUserId,
          usageDay: "2026-12-02",
          now: at,
          until: new Date(at.getTime() + 180_000),
        });

      // result verification
      expect(await claim(fixture.userA, now)).toBe(true);
      expect(await claim(fixture.userA, now)).toBe(false);
      expect(await claim(fixture.userB, now)).toBe(true);

      await repo.releaseRequest(fixture.companyA, fixture.userA, until);
      expect(await claim(fixture.userA, now)).toBe(true);

      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, randomUUID(), 1, true));
      expect(await claim(fixture.userA, now)).toBe(true);
      expect(await claim(fixture.userA, new Date(until.getTime() - 1_000))).toBe(false);
      expect(await claim(fixture.userA, until)).toBe(true);

      // state verification: a claim alone counts no request
      const loaded = await repo.load(fixture.companyA, fixture.userB, "2026-12-02");

      expect(loaded.usage.requests).toBe(0);
    });

    it("releases only the request's own claim, never a later request's", async () => {
      const repo = fixture.repository();
      const first = new Date("2026-12-02T10:00:00Z");
      const firstUntil = new Date("2026-12-02T10:03:00Z");
      const later = new Date("2026-12-02T10:04:00Z");
      const laterUntil = new Date("2026-12-02T10:07:00Z");

      const claim = (at: Date, until: Date) =>
        repo.claimRequest({
          companyId: fixture.companyA,
          ownerUserId: fixture.userA,
          usageDay: "2026-12-02",
          now: at,
          until,
        });

      expect(await claim(first, firstUntil)).toBe(true);
      // The first request stalls past its claim; a later one claims the conversation.
      expect(await claim(later, laterUntil)).toBe(true);

      // The stalled request fails and releases: the later claim stays.
      await repo.releaseRequest(fixture.companyA, fixture.userA, firstUntil);

      // result verification
      expect(await claim(later, new Date(later.getTime() + 180_000))).toBe(false);

      await repo.releaseRequest(fixture.companyA, fixture.userA, laterUntil);
      expect(await claim(later, new Date(later.getTime() + 180_000))).toBe(true);
    });

    it("ends only the saving request's own claim, never a later request's", async () => {
      const repo = fixture.repository();
      const first = new Date("2026-12-02T10:00:00Z");
      const firstUntil = new Date("2026-12-02T10:03:00Z");
      const later = new Date("2026-12-02T10:04:00Z");
      const laterUntil = new Date("2026-12-02T10:07:00Z");

      const claim = (at: Date, until: Date) =>
        repo.claimRequest({
          companyId: fixture.companyA,
          ownerUserId: fixture.userA,
          usageDay: "2026-12-02",
          now: at,
          until,
        });

      expect(await claim(first, firstUntil)).toBe(true);
      // The first request stalls past its claim; a later one claims the conversation.
      expect(await claim(later, laterUntil)).toBe(true);

      // The stalled request answers at last and saves its turn: the later claim stays.
      await repo.saveTurn({
        ...sampleTurn(fixture.companyA, fixture.userA, randomUUID(), 1, true),
        claimUntil: firstUntil,
      });

      // result verification
      expect(await claim(later, new Date(later.getTime() + 180_000))).toBe(false);

      // state verification: the stalled request's turn still counts.
      expect((await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).usage.requests).toBe(
        1,
      );
    });

    it("gives the panel each message with its latest reply and steps, and nothing the model input needs", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();

      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true));
      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, conversationId, 2, false));

      const history = await repo.history(fixture.companyA, fixture.userA);

      // state verification
      expect(history.nextPosition).toBe(3);
      expect(history.messages.map((message) => message.text)).toEqual(["Pedido 1", "Pedido 2"]);
      expect(history.messages[1]?.runs[0]?.reply).toBe("Resposta 2");
      expect(history.messages[1]?.runs[0]?.outcome).toBe("completed");
      expect(history.messages[1]?.runs[0]?.steps).toEqual([
        expect.objectContaining({ action: "searchLotes", outcome: "applied" }),
      ]);

      const everything = JSON.stringify(history);

      expect(everything).not.toContain("Bloco + Pedido");
      expect(everything).not.toContain("distanceKm");
      expect(everything).not.toContain("modelMessages");
      expect(everything).not.toContain("viewAtSend");
    });

    it("gives an empty history to a person with no conversation, and to another person or company", async () => {
      const repo = fixture.repository();

      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, randomUUID(), 1, true));

      for (const [companyId, userId] of [
        [fixture.companyA, fixture.userB],
        [fixture.companyB, fixture.userA],
      ] as const) {
        expect(await repo.history(companyId, userId)).toEqual({
          messages: [],
          summarizedThrough: null,
          nextPosition: 1,
        });
      }
    });

    it("stores a summary with the last message it covers, replaces it, and drops it with that message", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();
      const ids = new Map<number, string>();
      const messageIdAt = (position: number) => ids.get(position) ?? "";

      const person = (position: number, summaryOn?: number, text = "") => ({
        ...sampleTurn(fixture.companyA, fixture.userA, conversationId, position, position === 1),
        summary: summaryOn === undefined ? undefined : { messageId: messageIdAt(summaryOn), text },
      });

      for (const position of [1, 2, 3]) {
        const turn = person(position);

        ids.set(position, turn.message.id);
        await repo.saveTurn(turn);
      }

      expect((await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).summary).toBeNull();

      await repo.saveTurn(person(4, 2, "Primeiro resumo"));

      // state verification: stored with message 2, which it covers up to
      const first = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(first.summary).toEqual({
        messageId: messageIdAt(2),
        throughPosition: 2,
        text: "Primeiro resumo",
      });

      // A later compaction replaces it: one summary per conversation.
      await repo.saveTurn(person(5, 3, "Segundo resumo"));

      const second = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(second.summary?.throughPosition).toBe(3);
      expect(second.summary?.text).toBe("Segundo resumo");

      // Another person's discard touches nothing of this conversation.
      await repo.discardFrom(fixture.companyA, fixture.userB, 1);
      expect(
        (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages,
      ).toHaveLength(5);

      // Discarding after the covered message keeps the summary.
      await repo.discardFrom(fixture.companyA, fixture.userA, 4);

      const kept = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(kept.messages).toHaveLength(3);
      expect(kept.summary?.throughPosition).toBe(3);

      // Discarding from the covered message deletes the summary with it, and the daily count stays.
      await repo.discardFrom(fixture.companyA, fixture.userA, 3);

      const dropped = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(dropped.messages).toHaveLength(2);
      expect(dropped.summary).toBeNull();
      expect(dropped.nextPosition).toBe(3);
      expect(dropped.usage.requests).toBe(5);
    });

    it("loads the runs only of the messages after the summary, and parses nothing of the covered ones", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();
      const ids = new Map<number, string>();

      for (const position of [1, 2, 3, 4]) {
        const turn = sampleTurn(
          fixture.companyA,
          fixture.userA,
          conversationId,
          position,
          position === 1,
        );

        ids.set(position, turn.message.id);
        await repo.saveTurn(
          position === 4
            ? { ...turn, summary: { messageId: ids.get(2) ?? "", text: "Resumo" } }
            : turn,
        );
      }

      // Messages 1 and 2 are covered: their stored model messages are never read.
      for (const position of [1, 2])
        await fixture.corruptModelMessagesOf?.(ids.get(position) ?? "");

      const loaded = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      // state verification
      expect(loaded.summary?.throughPosition).toBe(2);
      expect(loaded.messages.map((message) => message.runs.length)).toEqual([0, 0, 1, 1]);
      expect(loaded.messages.map((message) => message.turnInput)).toEqual([
        "Bloco + Pedido 1",
        "Bloco + Pedido 2",
        "Bloco + Pedido 3",
        "Bloco + Pedido 4",
      ]);
      expect(loaded.messages[2]?.runs[0]?.modelMessages).toEqual([
        { role: "assistant", content: "Resposta 3" },
      ]);
      expect(loaded.messages[3]?.runs[0]?.steps).toEqual([
        expect.objectContaining({ action: "searchLotes", input: { distanceKm: 30 } }),
      ]);

      const history = await repo.history(fixture.companyA, fixture.userA);

      expect(history.summarizedThrough).toBe(2);
      expect(history.messages.map((message) => message.runs.length)).toEqual([1, 1, 1, 1]);
    });

    it("keeps private rows inaccessible after the owning account is removed", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();

      await repo.saveTurn(sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true));
      await fixture.removeUser(fixture.userA);

      const afterRemoval = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      // state verification
      expect(afterRemoval.conversationId).toBeNull();
      expect(afterRemoval.messages).toEqual([]);
      expect(afterRemoval.usage.requests).toBe(0);
    });
  });
}

describeContract("InMemoryConversationRepositorySpy contract", async () => createInMemoryFixture());

describeContract("DrizzleConversationRepository contract", createDrizzleFixture);

// The Worker allows 50 subrequests per request: the reads must not grow with the conversation.
describe("DrizzleConversationRepository subrequests", () => {
  let fixture: ConversationFixture;

  beforeAll(async () => {
    fixture = await createDrizzleFixture();
  });

  afterAll(async () => {
    await fixture?.close();
  });

  it.each([
    ["an empty conversation", 0],
    ["a conversation of three turns", 3],
  ])("loads %s and its history with one database request each", async (_name, turns) => {
    const repo = fixture.repository();

    const conversationId = randomUUID();

    await fixture.reset();

    for (let position = 1; position <= turns; position += 1) {
      await repo.saveTurn(
        sampleTurn(fixture.companyA, fixture.userA, conversationId, position, position === 1),
      );
    }

    const count = fixture.countRequests;

    if (count === undefined) throw new Error("The Drizzle fixture counts requests.");

    expect(
      await count.call(fixture, () => repo.load(fixture.companyA, fixture.userA, "2026-12-02")),
    ).toBe(1);
    expect(await count.call(fixture, () => repo.history(fixture.companyA, fixture.userA))).toBe(1);
  });
});
