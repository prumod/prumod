import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";
import { saveTurnUnderClaim } from "../../../../../../../tests/support/saveTurnUnderClaim.js";
import { defaultSearch } from "../../../../../../shared/modules/discovery/discovery.js";
import type {
  ConversationRepository,
  RecordAnswerRecord,
  SaveConfirmationRecord,
  SaveTurnRecord,
} from "./conversation.repository.js";
import { ConversationPositionConflict } from "../../domain/exceptions/conversationPositionConflict.exception.js";
import { ContextItem } from "../../domain/ContextItem.entity.js";
import type { ContextItemRepository } from "../contextItem/contextItem.repository.js";
import { InMemoryContextItemRepositorySpy } from "../contextItem/InMemoryContextItemRepositorySpy.js";
import { DrizzleContextItemRepository } from "../contextItem/DrizzleContextItemRepository.server.js";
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
  /** The context items of the same adapter: Reverter and «Nova conversa» change them in their batch. */
  contexts(): ContextItemRepository;
  reset(): Promise<void>;
  removeUser(userId: string): Promise<void>;
  /** The context items whose owner's account was removed: stored, and no longer anyone's. */
  orphanedItemCount(): Promise<number>;
  /** The database requests the callback makes; only an adapter that reaches a network has them. */
  countRequests?<T>(work: () => Promise<T>): Promise<number>;
  /** Makes a message's stored model messages unreadable, so a read that parses them fails. */
  corruptModelMessagesOf?(messageId: string): Promise<void>;
  /** Makes every deletion of a message fail until the returned function runs; only a real database can fail mid-batch. */
  refuseMessageDeletes?(): Promise<() => Promise<void>>;
  /** Makes every deletion of a conversation fail until the returned function runs: «Nova conversa»'s last statement. */
  refuseConversationDeletes?(): Promise<() => Promise<void>>;
  /** Puts a message's data changes back to waiting for the person, as a later turn would not leave them. */
  reopenPendingStepsOf(messageId: string): Promise<void>;
  close(): Promise<void>;
}

function createInMemoryFixture(): ConversationFixture {
  let items = new InMemoryContextItemRepositorySpy();
  let repo = new InMemoryConversationRepositorySpy(items);

  return {
    companyA: randomUUID(),
    companyB: randomUUID(),
    userA: "user-ana",
    userB: "user-bruno",
    repository() {
      return repo;
    },
    contexts() {
      return items;
    },
    async reset() {
      items = new InMemoryContextItemRepositorySpy();
      repo = new InMemoryConversationRepositorySpy(items);
    },
    async removeUser(userId) {
      repo.anonymizeOwner(userId);
    },
    async orphanedItemCount() {
      return items.orphanedCount();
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
  const contexts = new DrizzleContextItemRepository(webDb);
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

  // Each deletion of the table's rows fails until the returned function runs.
  const refuseDeletesOf = async (table: "conversation" | "conversation_message") => {
    const trigger = `refuse_${table}_delete`;

    await database.admin.query(
      `CREATE OR REPLACE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS
       $$ BEGIN RAISE EXCEPTION 'the test refuses the deletion of a row of ${table}'; END $$`,
    );
    await database.admin.query(
      `CREATE TRIGGER ${trigger} BEFORE DELETE ON ${table}
       FOR EACH ROW EXECUTE FUNCTION ${trigger}()`,
    );

    return async () => {
      await database.admin.query(`DROP TRIGGER IF EXISTS ${trigger} ON ${table}`);
    };
  };

  return {
    companyA,
    companyB,
    userA,
    userB,
    repository() {
      return repo;
    },
    contexts() {
      return contexts;
    },
    reset: seed,
    async removeUser(userId) {
      await database.admin.query('DELETE FROM "user" WHERE id = $1', [userId]);
    },
    async orphanedItemCount() {
      const result = await database.admin.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM context_item WHERE owner_user_id IS NULL",
      );

      return result.rows[0]?.n ?? 0;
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
    refuseMessageDeletes: () => refuseDeletesOf("conversation_message"),
    refuseConversationDeletes: () => refuseDeletesOf("conversation"),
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
    run: {
      id: randomUUID(),
      position: runPosition,
      modelMessages: [{ role: "assistant", content: "Feito." }],
      outcome: "completed",
      reply: "Feito.",
      createdAt: new Date("2026-12-02T10:01:00Z"),
    },
    steps: [],
    // The claim of a confirmation clicked at 10:00.
    claimUntil: new Date("2026-12-02T10:03:00Z"),
  };
}

/**
 * The person's answer to the turn's pending step, as the use case records it once the change
 * applied, under the claim `claimOfConfirmation` takes.
 */
function answerOf(
  turn: ReturnType<typeof pendingTurn>,
  as: { companyId: string; ownerUserId: string },
): RecordAnswerRecord {
  return {
    ...as,
    messageId: turn.message.id,
    answer: {
      stepId: turn.steps[0]!.id,
      confirmation: "confirmed",
      outcome: "applied",
      effect: "Nome mudado.",
      dataChanges: [],
    },
    claimUntil: new Date("2026-12-02T10:03:00Z"),
  };
}

/** The data change the confirmation of `pendingTurn`'s step plans, from its old to its new name. */
const RENAME = {
  entity: "company",
  entityId: "company-a",
  field: "name",
  oldValue: "Prumod de teste",
  newValue: "Prumod Leiria",
  label: "nome",
  from: { text: "Prumod de teste" },
  to: { text: "Prumod Leiria" },
};

/** The intent a confirmation records before it writes: the planned outcome, `applying`. */
function intentOf(
  turn: ReturnType<typeof pendingTurn>,
  as: { companyId: string; ownerUserId: string },
): RecordAnswerRecord {
  const answer = answerOf(turn, as);

  return {
    ...answer,
    answer: {
      ...answer.answer,
      confirmation: "applying",
      effect: "Perfil da empresa atualizado (nome).",
      dataChanges: [RENAME],
    },
  };
}

/** The claim that `confirmationOf` was made under: taken at 10:00, held until 10:03. */
function claimOfConfirmation(
  repo: ConversationRepository,
  as: { companyId: string; ownerUserId: string },
  at = new Date("2026-12-02T10:00:00Z"),
  until = new Date("2026-12-02T10:03:00Z"),
) {
  return repo.claimRequest({ ...as, usageDay: "2026-12-02", now: at, until });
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

      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true),
      );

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
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);
      await repo.recordAnswer(answerOf(turn, as));

      const saved = await repo.saveConfirmation(confirmationOf(turn, as));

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

      await saveTurnUnderClaim(repo, turn);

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

        await saveTurnUnderClaim(repo, turn);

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

    it("records an answer on its own: the step keeps the outcome although no run follows", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());

      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);

      const stored = await repo.recordAnswer(answerOf(turn, as));

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // result verification
      expect(stored).toBe(true);
      // state verification
      expect(message?.runs).toHaveLength(1);
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "confirmed",
        outcome: "applied",
        effect: "Nome mudado.",
      });
    });

    it("keeps the outcome of a step that was already answered", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);
      await repo.recordAnswer(answerOf(turn, as));

      const again = answerOf(turn, as);

      await repo.recordAnswer({
        ...again,
        answer: { ...again.answer, outcome: "refused", effect: "Nada a mudar." },
      });

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // state verification: the first outcome stays; a retry cannot rewrite the audit
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "confirmed",
        outcome: "applied",
        effect: "Nome mudado.",
      });
    });

    it.each([
      ["another person of the company", "companyA", "userB"],
      ["the person in another company", "companyB", "userA"],
    ] as const)("records no answer for %s", async (_name, company, user) => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());
      const as = { companyId: fixture[company], ownerUserId: fixture[user] };

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);
      await repo.recordAnswer(answerOf(turn, as));

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // state verification
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "pending",
        outcome: "awaitingConfirmation",
      });
    });

    it("records an answer only for the steps of the message it names, not those of another message of the person", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();
      const first = pendingTurn(fixture.companyA, fixture.userA, conversationId, 1);
      const second = pendingTurn(fixture.companyA, fixture.userA, conversationId, 2);
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, first);
      await saveTurnUnderClaim(repo, second);
      await fixture.reopenPendingStepsOf(first.message.id);
      await claimOfConfirmation(repo, as);

      // The answer is for the second message, but names the first message's step.
      await repo.recordAnswer({ ...answerOf(first, as), messageId: second.message.id });

      const [firstMessage] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02"))
        .messages;

      // state verification
      expect(firstMessage?.runs[0]?.steps[0]?.confirmation).toBe("pending");
    });

    it("records a confirmed change's intent before its write, and its outcome after (review D, finding 1)", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);

      const intended = await repo.recordAnswer(intentOf(turn, as));
      const [applying] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;
      const [shown] = (await repo.history(fixture.companyA, fixture.userA)).messages;
      const { claimUntil: _claimUntil, ...outcome } = answerOf(turn, as);

      await repo.recordOutcome({
        ...outcome,
        answer: { ...outcome.answer, confirmation: "confirmed", dataChanges: [RENAME] },
      });

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // result verification
      expect(intended).toBe(true);
      // state verification: the planned outcome is stored, then the write's outcome replaces it
      expect(applying?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "applying",
        outcome: "applied",
        effect: "Perfil da empresa atualizado (nome).",
        dataChanges: [RENAME],
      });
      expect(shown?.runs[0]?.steps[0]?.confirmation).toBe("applying");
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "confirmed",
        outcome: "applied",
        effect: "Nome mudado.",
        dataChanges: [RENAME],
      });
    });

    it("records no answer and no intent once the request's claim is another request's (review D, finding 2)", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);
      // The lease ran out and a later request took the conversation.
      await claimOfConfirmation(
        repo,
        as,
        new Date("2026-12-02T10:04:00Z"),
        new Date("2026-12-02T10:07:00Z"),
      );

      const intended = await repo.recordAnswer(intentOf(turn, as));
      const answered = await repo.recordAnswer(answerOf(turn, as));

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // result verification
      expect([intended, answered]).toEqual([false, false]);
      // state verification
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "pending",
        outcome: "awaitingConfirmation",
      });
    });

    it("records an outcome only for a change that is applying", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };
      const { claimUntil: _claimUntil, ...outcome } = answerOf(turn, as);

      await saveTurnUnderClaim(repo, turn);
      await repo.recordOutcome({
        ...outcome,
        answer: { ...outcome.answer, confirmation: "confirmed" },
      });

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // state verification: a change still waiting for the person takes no outcome
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "pending",
        outcome: "awaitingConfirmation",
      });
    });

    it("records the outcome of an applying change whoever holds the conversation by now", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };
      const { claimUntil: _claimUntil, ...outcome } = answerOf(turn, as);

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);
      await repo.recordAnswer(intentOf(turn, as));
      await repo.releaseRequest(as.companyId, as.ownerUserId, new Date("2026-12-02T10:03:00Z"));
      await repo.recordOutcome({
        ...outcome,
        answer: { ...outcome.answer, confirmation: "confirmed" },
      });

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // state verification: the write happened, so its outcome is stored
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "confirmed",
        outcome: "applied",
        effect: "Nome mudado.",
      });
    });

    it("settles an applying change with an answer under the claim, and leaves it applying when a new turn is saved", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();
      const turn = pendingTurn(fixture.companyA, fixture.userA, conversationId);
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);
      await repo.recordAnswer(intentOf(turn, as));
      await saveTurnUnderClaim(
        repo,
        sampleTurn(as.companyId, as.ownerUserId, conversationId, 2, false),
      );

      const { messages: afterTurnMessages } = await repo.load(
        fixture.companyA,
        fixture.userA,
        "2026-12-02",
      );

      const [afterTurn] = afterTurnMessages;

      await claimOfConfirmation(repo, as);

      const settled = await repo.recordAnswer({
        ...answerOf(turn, as),
        answer: {
          ...answerOf(turn, as).answer,
          outcome: "refused",
          reason: "changedMeanwhile",
          effect: "Não se sabe.",
        },
      });

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // result verification
      expect(settled).toBe(true);
      // state verification: the new turn was stored (it was not refused), and it leaves «Não
      // confirmada» only the changes still waiting
      expect(afterTurnMessages.map((message) => message.position)).toEqual([1, 2]);
      expect(afterTurn?.runs[0]?.steps[0]?.confirmation).toBe("applying");
      expect(message?.runs[0]?.steps[0]).toMatchObject({
        confirmation: "confirmed",
        outcome: "refused",
        reason: "changedMeanwhile",
      });
    });

    it("loads the runs of a message a summary covers when one of its changes is still applying", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();
      const turn = pendingTurn(fixture.companyA, fixture.userA, conversationId);
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, turn);
      await claimOfConfirmation(repo, as);
      await repo.recordAnswer(intentOf(turn, as));

      const second = sampleTurn(as.companyId, as.ownerUserId, conversationId, 2, false);

      await saveTurnUnderClaim(repo, second);
      await saveTurnUnderClaim(repo, {
        ...sampleTurn(as.companyId, as.ownerUserId, conversationId, 3, false),
        summary: { messageId: second.message.id, text: "Resumo" },
      });

      const loaded = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      // state verification: messages 1 and 2 are covered, and only message 1 holds an applying step
      expect(loaded.summary?.throughPosition).toBe(2);
      expect(loaded.messages.map((message) => message.runs.length)).toEqual([1, 0, 1]);
      expect(loaded.messages[0]?.runs[0]?.steps[0]?.confirmation).toBe("applying");
    });

    it("refuses a confirmation for a message that does not exist and leaves the conversation as it was", async () => {
      const repo = fixture.repository();
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());

      await saveTurnUnderClaim(repo, turn);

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

      await saveTurnUnderClaim(
        repo,
        pendingTurn(fixture.companyA, fixture.userA, conversationId, 1),
      );
      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 2, false),
      );

      const [first] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // state verification
      expect(first?.runs[0]?.steps[0]?.confirmation).toBe("naoConfirmada");
    });

    it("scopes conversations strictly by company and owner", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();

      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true),
      );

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

      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true),
      );

      // result verification
      const conflict = await saveTurnUnderClaim(
        repo,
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

      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true, "2026-12-02"),
      );

      const nextDayBefore = await repo.load(fixture.companyA, fixture.userA, "2026-12-03");

      // state verification
      expect(nextDayBefore.usage.requests).toBe(0);

      await saveTurnUnderClaim(
        repo,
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

      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, randomUUID(), 1, true),
      );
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

    it("refuses a stalled request's turn once a later request took the claim, saving and counting nothing (review E, finding 2)", async () => {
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

      // The stalled request answers at last and tries to save its turn.
      const saved = await repo.saveTurn({
        ...sampleTurn(fixture.companyA, fixture.userA, randomUUID(), 1, true),
        claimUntil: firstUntil,
      });

      // result verification
      expect(saved.isOk ? null : saved.error).toBeInstanceOf(ConversationPositionConflict);
      // state verification: no message and no request counted; the later request's claim stays
      const loaded = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(loaded.messages).toEqual([]);
      expect(loaded.usage.requests).toBe(0);
      expect(await repo.holdsClaim(fixture.companyA, fixture.userA, laterUntil)).toBe(true);
    });

    it("refuses a confirmation whose claim a later request took, and leaves that request's claim (risk N1, gate 3)", async () => {
      const repo = fixture.repository();
      const first = new Date("2026-12-02T10:00:00Z");
      const firstUntil = new Date("2026-12-02T10:03:00Z");
      const later = new Date("2026-12-02T10:04:00Z");
      const laterUntil = new Date("2026-12-02T10:07:00Z");
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };

      await saveTurnUnderClaim(repo, turn);

      expect(await claimOfConfirmation(repo, as, first, firstUntil)).toBe(true);
      // The confirmation stalls past its claim; a later request claims the conversation.
      expect(await claimOfConfirmation(repo, as, later, laterUntil)).toBe(true);

      // The stalled confirmation answers at last and tries to save: the claim is no longer its own.
      const saved = await repo.saveConfirmation({
        ...confirmationOf(turn, as),
        claimUntil: firstUntil,
      });

      const [message] = (await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages;

      // result verification
      expect(saved.isOk ? null : saved.error).toBeInstanceOf(ConversationPositionConflict);
      // state verification: no run was stored, and the later claim stays
      expect(message?.runs).toHaveLength(1);
      expect(await claimOfConfirmation(repo, as, later, new Date(later.getTime() + 180_000))).toBe(
        false,
      );

      await repo.releaseRequest(fixture.companyA, fixture.userA, laterUntil);
      expect(await claimOfConfirmation(repo, as, later, new Date(later.getTime() + 180_000))).toBe(
        true,
      );
    });

    it("tells whether a claim is still the request's own", async () => {
      const repo = fixture.repository();
      const as = { companyId: fixture.companyA, ownerUserId: fixture.userA };
      const firstUntil = new Date("2026-12-02T10:03:00Z");
      const later = new Date("2026-12-02T10:04:00Z");

      expect(await repo.holdsClaim(as.companyId, as.ownerUserId, firstUntil)).toBe(false);

      await claimOfConfirmation(repo, as);

      // result verification
      expect(await repo.holdsClaim(as.companyId, as.ownerUserId, firstUntil)).toBe(true);
      expect(
        await repo.holdsClaim(as.companyId, as.ownerUserId, new Date("2026-12-02T10:05:00Z")),
      ).toBe(false);

      await claimOfConfirmation(repo, as, later, new Date(later.getTime() + 180_000));

      // The later request's claim replaced it.
      expect(await repo.holdsClaim(as.companyId, as.ownerUserId, firstUntil)).toBe(false);

      await repo.releaseRequest(as.companyId, as.ownerUserId, new Date(later.getTime() + 180_000));
      expect(
        await repo.holdsClaim(as.companyId, as.ownerUserId, new Date(later.getTime() + 180_000)),
      ).toBe(false);
    });

    it("ends the confirming request's own claim", async () => {
      const repo = fixture.repository();
      const now = new Date("2026-12-02T10:00:00Z");
      const until = new Date("2026-12-02T10:03:00Z");
      const turn = pendingTurn(fixture.companyA, fixture.userA, randomUUID());

      await saveTurnUnderClaim(repo, turn);

      const claim = () =>
        repo.claimRequest({
          companyId: fixture.companyA,
          ownerUserId: fixture.userA,
          usageDay: "2026-12-02",
          now,
          until,
        });

      expect(await claim()).toBe(true);

      (
        await repo.saveConfirmation({
          ...confirmationOf(turn, { companyId: fixture.companyA, ownerUserId: fixture.userA }),
          claimUntil: until,
        })
      ).getOrThrow();

      // result verification: the conversation can be claimed again at once
      expect(await claim()).toBe(true);
    });

    it("claims and releases a person's conversation in the same company only (risk N2)", async () => {
      const repo = fixture.repository();
      const now = new Date("2026-12-02T10:00:00Z");
      const until = new Date("2026-12-02T10:03:00Z");

      const claimIn = (companyId: string) =>
        repo.claimRequest({
          companyId,
          ownerUserId: fixture.userA,
          usageDay: "2026-12-02",
          now,
          until,
        });

      expect(await claimIn(fixture.companyA)).toBe(true);
      await repo.releaseRequest(fixture.companyA, fixture.userA, until);

      // result verification: the person's usage belongs to company A, so company B's request is
      // refused, rather than taking a claim that only company A's release could end
      expect(await claimIn(fixture.companyB)).toBe(false);

      // state verification: the refusal left the conversation free for company A
      expect(await claimIn(fixture.companyA)).toBe(true);
    });

    it("gives the panel each message with its latest reply and steps, and nothing the model input needs", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();

      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true),
      );
      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 2, false),
      );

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

      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, randomUUID(), 1, true),
      );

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
        await saveTurnUnderClaim(repo, turn);
      }

      expect((await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).summary).toBeNull();

      await saveTurnUnderClaim(repo, person(4, 2, "Primeiro resumo"));

      // state verification: stored with message 2, which it covers up to
      const first = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(first.summary).toEqual({
        messageId: messageIdAt(2),
        throughPosition: 2,
        text: "Primeiro resumo",
      });

      // A later compaction replaces it: one summary per conversation.
      await saveTurnUnderClaim(repo, person(5, 3, "Segundo resumo"));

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

    it("«Nova conversa» drops the summary with the conversation's messages", async () => {
      const repo = fixture.repository();
      const conversationId = randomUUID();
      const first = sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true);
      const second = sampleTurn(fixture.companyA, fixture.userA, conversationId, 2, false);

      await saveTurnUnderClaim(repo, first);
      await saveTurnUnderClaim(repo, {
        ...second,
        summary: { messageId: second.message.id, text: "Resumo da conversa" },
      });

      await repo.discardConversation(fixture.companyA, fixture.userA);

      const after = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      // state verification
      expect(after.conversationId).toBeNull();
      expect(after.messages).toEqual([]);
      expect(after.summary).toBeNull();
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
        await saveTurnUnderClaim(
          repo,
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

      await saveTurnUnderClaim(
        repo,
        sampleTurn(fixture.companyA, fixture.userA, conversationId, 1, true),
      );
      await fixture.removeUser(fixture.userA);

      const afterRemoval = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      // state verification
      expect(afterRemoval.conversationId).toBeNull();
      expect(afterRemoval.messages).toEqual([]);
      expect(afterRemoval.usage.requests).toBe(0);
    });

    it("«Nova conversa» leaves the rows of a removed account alone: a sent item stays stored", async () => {
      const repo = fixture.repository();
      const contexts = fixture.contexts();
      const [m1] = await seedMessages(fixture, fixture.userA, 1);

      const sentWithM1 = itemOf(fixture, fixture.userA, "Enviado antes de a conta sair").sendWith(
        m1!,
      );

      await contexts.add(sentWithM1);
      await fixture.removeUser(fixture.userA);

      await repo.discardConversation(fixture.companyA, fixture.userA);

      // state verification: the removed account's item is still stored, and nobody's rows were changed by it
      expect(await fixture.orphanedItemCount()).toBe(1);
    });

    it("Reverter returns the message's items to unsent and deletes what a discarded reply wrote or a later message sent", async () => {
      const repo = fixture.repository();
      const contexts = fixture.contexts();
      const [, m2, m3] = await seedMessages(fixture, fixture.userA, 3);
      const [bruno1, bruno2] = await seedMessages(fixture, fixture.userB, 2);

      const sentWithM2 = itemOf(fixture, fixture.userA, "Estas interessam").sendWith(m2!);

      const writtenInM2 = itemOf(
        fixture,
        fixture.userA,
        "Prazos a confirmar",
        "assistant",
      ).writtenIn(m2!);

      const laterSent = itemOf(fixture, fixture.userA, "Prazo de execução").sendWith(m3!);
      const writtenInM3 = itemOf(fixture, fixture.userA, "Outra nota", "assistant").writtenIn(m3!);
      const unsent = itemOf(fixture, fixture.userA, "Ainda por enviar");
      const brunoSent = itemOf(fixture, fixture.userB, "Do Bruno").sendWith(bruno2!);

      // The assistant's item the person edited: no longer written in the reply, so it is the person's.
      const assistantEdited = itemOf(
        fixture,
        fixture.userA,
        "Confirmar prazos",
        "assistant",
      ).writtenIn(m2!);

      const edited = assistantEdited
        .edit("Confirmar prazos com a direção", new Date(AT.getTime() + 1000))
        .getOrThrow();

      for (const item of [
        sentWithM2,
        writtenInM2,
        laterSent,
        writtenInM3,
        unsent,
        brunoSent,
        assistantEdited,
      ]) {
        await contexts.add(item);
      }

      (await contexts.save(edited)).getOrThrow();

      await repo.discardFrom(fixture.companyA, fixture.userA, 2);

      // result verification: what the person has unsent now
      const unsentIds = (await contexts.unsentOf(fixture.companyA, fixture.userA)).map(
        (item) => item.id,
      );

      expect(unsentIds.sort()).toEqual([sentWithM2.id, edited.id, unsent.id].sort());

      // state verification: the comment that went with the reverted message is listed again, as the person's
      const returned = await contexts.find(fixture.companyA, fixture.userA, sentWithM2.id);

      expect(returned?.isUnsent).toBe(true);
      expect(returned?.author).toBe("person");

      // state verification: the edited assistant item keeps its text and is the person's
      const kept = await contexts.find(fixture.companyA, fixture.userA, edited.id);

      expect(kept?.author).toBe("person");
      expect(kept?.writtenInMessageId).toBeNull();
      expect(kept?.text).toBe("Confirmar prazos com a direção");

      // state verification: items written in a discarded reply, and items sent with a later message, are gone
      expect(await contexts.find(fixture.companyA, fixture.userA, writtenInM2.id)).toBeUndefined();
      expect(await contexts.find(fixture.companyA, fixture.userA, laterSent.id)).toBeUndefined();
      expect(await contexts.find(fixture.companyA, fixture.userA, writtenInM3.id)).toBeUndefined();

      // state verification: another person's conversation and items are untouched
      const brunoLoaded = await repo.load(fixture.companyA, fixture.userB, "2026-12-02");

      expect(brunoLoaded.messages.map((message) => message.position)).toEqual([1, 2]);
      expect(
        (await contexts.sentOf(fixture.companyA, fixture.userB)).map((item) => item.id),
      ).toEqual([brunoSent.id]);
      expect(bruno1).toBeDefined();
    });

    it("Reverter returns an assistant item that a kept reply wrote and the reverted message sent: unsent, still the assistant's, still written in the kept reply", async () => {
      const repo = fixture.repository();
      const contexts = fixture.contexts();
      const [m1, m2] = await seedMessages(fixture, fixture.userA, 2);

      const written = itemOf(fixture, fixture.userA, "Prazos a confirmar", "assistant")
        .writtenIn(m1!)
        .sendWith(m2!);

      await contexts.add(written);

      await repo.discardFrom(fixture.companyA, fixture.userA, 2);

      // result verification: the item is unsent again
      const unsentIds = (await contexts.unsentOf(fixture.companyA, fixture.userA)).map(
        (item) => item.id,
      );

      expect(unsentIds).toEqual([written.id]);

      // state verification: still the assistant's, and still written in the kept reply M1
      const returned = await contexts.find(fixture.companyA, fixture.userA, written.id);

      expect(returned?.isUnsent).toBe(true);
      expect(returned?.author).toBe("assistant");
      expect(returned?.writtenInMessageId).toBe(m1);

      // state verification: M1 is kept and M2 is gone
      const loaded = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(loaded.messages.map((message) => message.position)).toEqual([1]);
    });

    it("Reverter leaves an item that an earlier, kept message sent still sent (risk gate S2)", async () => {
      const repo = fixture.repository();
      const contexts = fixture.contexts();
      const [m1, m2] = await seedMessages(fixture, fixture.userA, 2);

      const sentWithM1 = itemOf(fixture, fixture.userA, "Enviado com a primeira").sendWith(m1!);
      const sentWithM2 = itemOf(fixture, fixture.userA, "Enviado com a segunda").sendWith(m2!);

      await contexts.add(sentWithM1);
      await contexts.add(sentWithM2);

      await repo.discardFrom(fixture.companyA, fixture.userA, 2);

      // result verification: only the reverted message's item is unsent again
      expect(
        (await contexts.unsentOf(fixture.companyA, fixture.userA)).map((item) => item.id),
      ).toEqual([sentWithM2.id]);

      // state verification: the kept message's item is still sent, with that message
      const sent = await contexts.sentOf(fixture.companyA, fixture.userA);

      expect(sent.map((item) => item.id)).toEqual([sentWithM1.id]);
      expect(sent[0]?.sentWithMessageId).toBe(m1);
    });

    it("Reverter that names no message of the person's conversation deletes nothing of another person's", async () => {
      const repo = fixture.repository();
      const contexts = fixture.contexts();
      const [bruno1, bruno2] = await seedMessages(fixture, fixture.userB, 2);
      const brunoSent = itemOf(fixture, fixture.userB, "Do Bruno").sendWith(bruno2!);

      await contexts.add(brunoSent);

      // A forged position: Ana has no conversation, so no message of hers is at position 1.
      await repo.discardFrom(fixture.companyA, fixture.userA, 1);

      // state verification
      expect(
        (await repo.load(fixture.companyA, fixture.userB, "2026-12-02")).messages,
      ).toHaveLength(2);
      expect(
        (await contexts.sentOf(fixture.companyA, fixture.userB)).map((item) => item.id),
      ).toEqual([brunoSent.id]);
      expect(bruno1).toBeDefined();
    });

    it("«Nova conversa» deletes the conversation and every sent item, and keeps each unsent item, the assistant's included", async () => {
      const repo = fixture.repository();
      const contexts = fixture.contexts();
      const [m1, m2] = await seedMessages(fixture, fixture.userA, 2);
      const [, brunoMessage2] = await seedMessages(fixture, fixture.userB, 2);

      const unsent = itemOf(fixture, fixture.userA, "Ainda por enviar");
      const sentWithM1 = itemOf(fixture, fixture.userA, "Enviado com o pedido 1").sendWith(m1!);

      const assistantUnsent = itemOf(
        fixture,
        fixture.userA,
        "Pavilhão com obra em curso",
        "assistant",
      ).writtenIn(m2!);

      const assistantSent = itemOf(fixture, fixture.userA, "Escrito e enviado", "assistant")
        .writtenIn(m1!)
        .sendWith(m2!);

      const brunoSent = itemOf(fixture, fixture.userB, "Do Bruno").sendWith(brunoMessage2!);

      for (const item of [unsent, sentWithM1, assistantUnsent, assistantSent, brunoSent]) {
        await contexts.add(item);
      }

      await repo.discardConversation(fixture.companyA, fixture.userA);

      // result verification: the person's unsent items survive, the assistant's unsent item as the assistant's
      const unsentAfter = await contexts.unsentOf(fixture.companyA, fixture.userA);

      expect(unsentAfter.map((item) => item.id).sort()).toEqual(
        [unsent.id, assistantUnsent.id].sort(),
      );

      const kept = await contexts.find(fixture.companyA, fixture.userA, assistantUnsent.id);

      expect(kept?.author).toBe("assistant");
      expect(kept?.writtenInMessageId).toBeNull();

      // state verification: sent items go with the conversation
      expect(await contexts.find(fixture.companyA, fixture.userA, sentWithM1.id)).toBeUndefined();
      expect(
        await contexts.find(fixture.companyA, fixture.userA, assistantSent.id),
      ).toBeUndefined();

      // state verification: the conversation is gone; another person's is not
      const after = await repo.load(fixture.companyA, fixture.userA, "2026-12-02");

      expect(after.conversationId).toBeNull();
      expect(after.messages).toEqual([]);
      expect(
        (await repo.load(fixture.companyA, fixture.userB, "2026-12-02")).messages,
      ).toHaveLength(2);
      expect(
        (await contexts.sentOf(fixture.companyA, fixture.userB)).map((item) => item.id),
      ).toEqual([brunoSent.id]);
    });

    it("«Nova conversa» does not reset the person's daily request count", async () => {
      const repo = fixture.repository();

      await seedMessages(fixture, fixture.userA, 2);
      await repo.discardConversation(fixture.companyA, fixture.userA);

      // state verification: the count is kept, as the assistant's daily limit requires
      expect((await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).usage.requests).toBe(
        2,
      );
    });
  });
}

/** The person's item of the test: a comment about a place, unsent unless the test sends or writes it. */
function itemOf(
  fixture: ConversationFixture,
  ownerUserId: string,
  text: string,
  author: "person" | "assistant" = "person",
): ContextItem {
  const made = ContextItem.comment({
    id: randomUUID(),
    companyId: fixture.companyA,
    ownerUserId,
    author,
    text,
    targets: { kind: "places", ids: ["11"] },
    now: AT,
  });

  if (!made.isOk) throw new Error(made.error.message);

  return made.value;
}

/** Stores `count` requests of the owner in one conversation; returns their message ids by position. */
async function seedMessages(
  fixture: ConversationFixture,
  ownerUserId: string,
  count: number,
): Promise<(string | undefined)[]> {
  const repo = fixture.repository();
  const conversationId = randomUUID();
  const ids: (string | undefined)[] = [];

  for (let position = 1; position <= count; position++) {
    const turn = sampleTurn(
      fixture.companyA,
      ownerUserId,
      conversationId,
      position,
      position === 1,
    );

    ids.push(turn.message.id);
    await saveTurnUnderClaim(repo, turn);
  }

  return ids;
}

const AT = new Date("2026-12-02T10:00:00Z");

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
      await saveTurnUnderClaim(
        repo,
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

// A Reverter or «Nova conversa» is one batch: when a later statement fails, the earlier ones are rolled back.
describe("DrizzleConversationRepository discard is atomic", () => {
  let fixture: ConversationFixture;

  beforeAll(async () => {
    fixture = await createDrizzleFixture();
  });

  afterAll(async () => {
    await fixture?.close();
  });

  it("Reverter that fails at its last statement changes no item and no message", async () => {
    const repo = fixture.repository();
    const contexts = fixture.contexts();
    const [, m2] = await seedMessages(fixture, fixture.userA, 2);
    const sentWithM2 = itemOf(fixture, fixture.userA, "Enviado com o pedido 2").sendWith(m2!);

    const writtenInM2 = itemOf(
      fixture,
      fixture.userA,
      "Escrito na resposta 2",
      "assistant",
    ).writtenIn(m2!);

    await contexts.add(sentWithM2);
    await contexts.add(writtenInM2);

    if (fixture.refuseMessageDeletes === undefined)
      throw new Error("The Drizzle fixture refuses deletes.");

    const allowDeletes = await fixture.refuseMessageDeletes();

    try {
      await expect(repo.discardFrom(fixture.companyA, fixture.userA, 2)).rejects.toThrow();
    } finally {
      await allowDeletes();
    }

    // state verification: the item statements that ran before the refused delete were rolled back
    expect(
      (await contexts.find(fixture.companyA, fixture.userA, sentWithM2.id))?.sentWithMessageId,
    ).toBe(m2);
    expect(await contexts.find(fixture.companyA, fixture.userA, writtenInM2.id)).toBeDefined();
    expect((await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages).toHaveLength(
      2,
    );
  });

  it("«Nova conversa» that fails at its last statement changes no item and no conversation", async () => {
    await fixture.reset();

    const repo = fixture.repository();
    const contexts = fixture.contexts();
    const [, m2] = await seedMessages(fixture, fixture.userA, 2);
    const sentWithM2 = itemOf(fixture, fixture.userA, "Enviado com o pedido 2").sendWith(m2!);

    const writtenInM2 = itemOf(
      fixture,
      fixture.userA,
      "Escrito na resposta 2",
      "assistant",
    ).writtenIn(m2!);

    await contexts.add(sentWithM2);
    await contexts.add(writtenInM2);

    if (fixture.refuseConversationDeletes === undefined)
      throw new Error("The Drizzle fixture refuses deletes.");

    const allowDeletes = await fixture.refuseConversationDeletes();

    try {
      await expect(repo.discardConversation(fixture.companyA, fixture.userA)).rejects.toThrow();
    } finally {
      await allowDeletes();
    }

    // state verification: the item statements that ran before the refused delete were rolled back
    expect(
      (await contexts.find(fixture.companyA, fixture.userA, sentWithM2.id))?.sentWithMessageId,
    ).toBe(m2);
    expect(
      (await contexts.find(fixture.companyA, fixture.userA, writtenInM2.id))?.writtenInMessageId,
    ).toBe(m2);
    expect((await repo.load(fixture.companyA, fixture.userA, "2026-12-02")).messages).toHaveLength(
      2,
    );
  });
});
