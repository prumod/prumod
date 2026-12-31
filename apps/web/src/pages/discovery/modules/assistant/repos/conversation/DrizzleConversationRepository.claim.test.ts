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

const DAY = "2026-12-02";

describe("an intent waits for the claim it checks (review E, finding 1)", () => {
  let database: DisposableDatabase;
  let repo: DrizzleConversationRepository;
  const companyId = randomUUID();
  const ownerUserId = "user-ana";
  const stepId = randomUUID();
  const messageId = randomUUID();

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
    await repo.claimRequest(seeded);
  });

  afterAll(async () => {
    await database.close();
  });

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
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM assistant_step WHERE id = $1 FOR UPDATE", [stepId]);

      const stored = repo.recordAnswer(intent).then((value) => {
        order.push("intent");

        return value;
      });

      await vi.waitFor(async () => expect(await waitingOn('update "assistant_step"')).toBe(1), {
        timeout: 10_000,
      });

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

      await vi.waitFor(
        async () => {
          const waiting = (await waitingOn('insert into "assistant_usage"')) === 1;

          expect(waiting || order.includes("successor")).toBe(true);
        },
        { timeout: 10_000 },
      );

      expect(order).toEqual([]);

      await holder.query("COMMIT");

      expect(await stored).toBe(true);
      expect(await successor).toBe(true);
    } finally {
      await holder.query("ROLLBACK").catch(() => undefined);
      holder.release();
    }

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

  it("lets no successor replace the claim before saveConfirmation has committed", async () => {
    const order: string[] = [];
    const holder = await database.admin.connect();
    const thirdClaim = new Date("2026-12-02T10:12:00Z");

    try {
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM conversation_message WHERE id = $1 FOR UPDATE", [
        messageId,
      ]);

      const saved = repo
        .saveConfirmation({
          companyId,
          ownerUserId,
          messageId,
          claimUntil: secondClaim,
          run: {
            id: randomUUID(),
            position: 2,
            modelMessages: [],
            outcome: "completed",
            reply: "Feito.",
            createdAt: new Date("2026-12-02T10:08:00Z"),
          },
          steps: [],
        })
        .then((value) => {
          order.push("confirmation");

          return value;
        });

      await vi.waitFor(async () => expect(await waitingOn('insert into "assistant_run"')).toBe(1), {
        timeout: 10_000,
      });

      const successor = repo
        .claimRequest({
          companyId,
          ownerUserId,
          usageDay: DAY,
          now: new Date("2026-12-02T10:09:00Z"),
          until: thirdClaim,
        })
        .then((value) => {
          order.push("successor");

          return value;
        });

      await vi.waitFor(
        async () => {
          const waiting = (await waitingOn('insert into "assistant_usage"')) === 1;

          expect(waiting || order.includes("successor")).toBe(true);
        },
        { timeout: 10_000 },
      );

      expect(order).toEqual([]);

      await holder.query("COMMIT");

      expect((await saved).isOk).toBe(true);
      expect(await successor).toBe(true);
      expect(order).toEqual(["confirmation", "successor"]);
    } finally {
      await holder.query("ROLLBACK").catch(() => undefined);
      holder.release();
    }

    const claim = await database.admin.query<{ until: Date }>(
      "SELECT in_flight_until AS until FROM assistant_usage WHERE company_id = $1 AND user_id = $2",
      [companyId, ownerUserId],
    );

    expect(claim.rows[0]?.until).toEqual(thirdClaim);
  });
});
