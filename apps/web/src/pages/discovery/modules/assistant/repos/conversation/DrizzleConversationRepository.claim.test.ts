import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";
import { defaultSearch } from "../../../../../../shared/modules/discovery/discovery.js";
import type { RecordAnswerRecord } from "./conversation.repository.js";
import { DrizzleConversationRepository } from "./DrizzleConversationRepository.server.js";

// The Drizzle adapter against PostgreSQL only: the race of a claim's replacement and an intent's
// write is between two statements of two transactions, which the in-memory spy cannot have.

const DAY = "2026-12-02";

describe("an intent waits for the claim it checks (review E, finding 1)", () => {
  let database: DisposableDatabase;
  let repo: DrizzleConversationRepository;
  const companyId = randomUUID();
  const ownerUserId = "user-ana";
  const stepId = randomUUID();
  const messageId = randomUUID();

  // Request A is sent at 10:00 and its claim ends at 10:03; request B is sent at 10:04.
  const firstClaim = new Date("2026-12-02T10:03:00Z");
  const secondClaim = new Date("2026-12-02T10:07:00Z");

  beforeAll(async () => {
    database = await createDisposableDatabase();
    repo = new DrizzleConversationRepository(
      createDb({ DATABASE_URL: database.urlAs("cairn_web") }),
    );

    await database.admin.query(
      `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
       VALUES ($1, 'Empresa A', 'Rua A', 'Leiria', 39.7436, -8.8071, 50)`,
      [companyId],
    );
    await database.admin.query(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES ($1, 'Ana', 'ana@exemplo.test', true)`,
      [ownerUserId],
    );

    // A confirmation's conversation: one message whose only step waits for the person.
    const now = new Date("2026-12-02T10:00:00Z");
    const seeded = { companyId, ownerUserId, usageDay: DAY, now, until: firstClaim };

    await repo.claimRequest(seeded);
    await repo.saveTurn({
      companyId,
      ownerUserId,
      conversationId: randomUUID(),
      createConversation: true,
      message: {
        id: messageId,
        position: 1,
        kind: "request",
        text: "muda o nome da empresa",
        viewAtSend: defaultSearch,
        turnInput: "Bloco + Pedido",
        createdAt: now,
      },
      run: {
        id: randomUUID(),
        position: 1,
        modelMessages: [],
        outcome: "awaitingConfirmation",
        reply: "Confirmar?",
        createdAt: now,
      },
      steps: [
        {
          id: stepId,
          position: 1,
          action: "updateCompanyProfile",
          kind: "data",
          input: { name: "Prumod Leiria" },
          outcome: "awaitingConfirmation",
          effect: "Vai mudar o nome.",
          confirmation: "pending",
          dataChanges: [],
        },
      ],
      usageDay: DAY,
      claimUntil: firstClaim,
    });
    // The save ended the claim; the confirmation of request A claims the conversation again.
    await repo.claimRequest(seeded);
  });

  afterAll(async () => {
    await database.close();
  });

  /** How many sessions wait for a lock on a statement whose text starts with `statement`. */
  async function waitingOn(statement: string) {
    const result = await database.admin.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE $1",
      [`${statement}%`],
    );

    return result.rows[0]?.n ?? 0;
  }

  const intent: RecordAnswerRecord = {
    companyId,
    ownerUserId,
    messageId,
    claimUntil: firstClaim,
    answer: {
      stepId,
      confirmation: "applying",
      outcome: "applied",
      effect: "Perfil da empresa atualizado (nome).",
      dataChanges: [],
    },
  };

  it("lets no successor replace the claim before the intent that checks it has committed", async () => {
    const order: string[] = [];
    const holder = await database.admin.connect();

    try {
      // The lock stands for any slow statement of the intent's transaction: the intent waits on it.
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM assistant_step WHERE id = $1 FOR UPDATE", [stepId]);

      const stored = repo.recordAnswer(intent).then((value) => {
        order.push("intent");

        return value;
      });

      await vi.waitFor(async () => expect(await waitingOn('update "assistant_step"')).toBe(1), {
        timeout: 10_000,
      });

      // Request B is sent four minutes later, when A's claim has run out.
      const successor = repo
        .claimRequest({
          companyId,
          ownerUserId,
          usageDay: DAY,
          now: new Date("2026-12-02T10:04:00Z"),
          until: secondClaim,
        })
        .then((value) => {
          order.push("successor");

          return value;
        });

      // The successor's claim must wait for the intent's lock on the usage row (a condition, not a
      // timed wait): it has neither completed nor started to wait on nothing.
      await vi.waitFor(
        async () => {
          const waiting = (await waitingOn('insert into "assistant_usage"')) === 1;

          expect(waiting || order.includes("successor")).toBe(true);
        },
        { timeout: 10_000 },
      );

      // result verification: the successor has not replaced the claim yet
      expect(order).toEqual([]);

      await holder.query("COMMIT");

      // result verification: the intent is stored under A's claim, and B then takes the conversation.
      // The order of the two promises says nothing about the order of the commits; the state below does.
      expect(await stored).toBe(true);
      expect(await successor).toBe(true);
    } finally {
      await holder.query("ROLLBACK").catch(() => undefined);
      holder.release();
    }

    // state verification: the step is applying with its planned outcome, and B holds the claim
    const row = await database.admin.query<{ confirmation: string | null; applying: boolean }>(
      "SELECT confirmation, applying FROM assistant_step WHERE id = $1",
      [stepId],
    );

    const claim = await database.admin.query<{ until: Date }>(
      "SELECT in_flight_until AS until FROM assistant_usage WHERE company_id = $1 AND user_id = $2",
      [companyId, ownerUserId],
    );

    expect(row.rows[0]).toEqual({ confirmation: "confirmed", applying: true });
    expect(claim.rows[0]?.until).toEqual(secondClaim);
  });
});
