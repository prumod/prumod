import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";
import { defaultSearch } from "../../../../../../shared/modules/discovery/discovery.js";
import type { RecordAnswerRecord } from "./conversation.repository.js";
import { DrizzleConversationRepository } from "./DrizzleConversationRepository.server.js";

const DAY = "2026-12-02";

describe("a write that lands between the read and the write of a confirmation", () => {
  let database: DisposableDatabase;
  let repo: DrizzleConversationRepository;
  let companyId: string;
  let conversationId: string;
  let messageId: string;
  let stepId: string;

  const ownerUserId = "user-ana";
  const claim = new Date("2026-12-02T10:03:00Z");
  const successorClaim = new Date("2026-12-02T10:07:00Z");

  beforeEach(async () => {
    database = await createDisposableDatabase();
    repo = new DrizzleConversationRepository(
      createDb({ DATABASE_URL: database.urlAs("cairn_web") }),
    );
    companyId = randomUUID();
    conversationId = randomUUID();
    messageId = randomUUID();
    stepId = randomUUID();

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

    await repo.claimRequest({ companyId, ownerUserId, usageDay: DAY, now, until: claim });
    await repo.saveTurn({
      companyId,
      ownerUserId,
      conversationId,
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
      claimUntil: claim,
    });
    await repo.claimRequest({ companyId, ownerUserId, usageDay: DAY, now, until: claim });
  });

  afterEach(async () => {
    await database.close();
  });

  async function sessionsWaitingOnALock() {
    const result = await database.admin.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );

    return result.rows[0]?.n ?? 0;
  }

  async function landingFirst<T>(statement: string, values: unknown[], write: () => Promise<T>) {
    const holder = await database.admin.connect();
    let settled = false;

    try {
      await holder.query("BEGIN");
      await holder.query(statement, values);

      const written = write().finally(() => {
        settled = true;
      });

      await vi.waitFor(
        async () => expect(settled || (await sessionsWaitingOnALock()) === 1).toBe(true),
        { timeout: 10_000 },
      );
      await holder.query("COMMIT");

      return await written;
    } finally {
      await holder.query("ROLLBACK").catch(() => undefined);
      holder.release();
    }
  }

  function replacingTheClaim<T>(write: () => Promise<T>) {
    return landingFirst(
      "UPDATE assistant_usage SET in_flight_until = $1 WHERE user_id = $2",
      [successorClaim, ownerUserId],
      write,
    );
  }

  function cancellingTheStep<T>(write: () => Promise<T>) {
    return landingFirst(
      "UPDATE assistant_step SET confirmation = 'cancelled' WHERE id = $1",
      [stepId],
      write,
    );
  }

  async function stored() {
    const result = await database.admin.query<{
      confirmation: string | null;
      applying: boolean;
      until: Date | null;
      runs: number;
    }>(
      `SELECT s.confirmation, s.applying,
              (SELECT in_flight_until FROM assistant_usage WHERE user_id = $2) AS until,
              (SELECT count(*)::int FROM assistant_run WHERE message_id = $3) AS runs
         FROM assistant_step s WHERE s.id = $1`,
      [stepId, ownerUserId, messageId],
    );

    return result.rows[0];
  }

  const answer = (): RecordAnswerRecord => ({
    companyId,
    ownerUserId,
    messageId,
    claimUntil: claim,
    answer: {
      stepId,
      confirmation: "applying",
      outcome: "applied",
      effect: "Perfil da empresa atualizado (nome).",
      dataChanges: [],
    },
  });

  it("refuses a confirmation whose claim a later request took, and stores no run", async () => {
    const saved = await replacingTheClaim(() =>
      repo.saveConfirmation({
        companyId,
        ownerUserId,
        messageId,
        claimUntil: claim,
        run: {
          id: randomUUID(),
          position: 2,
          modelMessages: [],
          outcome: "completed",
          reply: "Feito.",
          createdAt: new Date("2026-12-02T10:08:00Z"),
        },
        steps: [],
      }),
    );

    expect(saved.isOk).toBe(false);
    expect(await stored()).toMatchObject({ runs: 1, until: successorClaim });
  });

  it("records no intent for a claim a later request took", async () => {
    expect(await replacingTheClaim(() => repo.recordAnswer(answer()))).toBe(false);
    expect(await stored()).toMatchObject({ confirmation: "pending", applying: false });
  });

  it("releases no claim that a later request took", async () => {
    await replacingTheClaim(() => repo.releaseRequest(companyId, ownerUserId, claim));

    expect((await stored())?.until).toEqual(successorClaim);
  });

  it("lets only one of two requests take an expired claim", async () => {
    const taken = await replacingTheClaim(() =>
      repo.claimRequest({
        companyId,
        ownerUserId,
        usageDay: DAY,
        now: new Date("2026-12-02T10:05:00Z"),
        until: new Date("2026-12-02T10:09:00Z"),
      }),
    );

    expect(taken).toBe(false);
    expect((await stored())?.until).toEqual(successorClaim);
  });

  it("records no intent on a step that another answer settled", async () => {
    expect(await cancellingTheStep(() => repo.recordAnswer(answer()))).toBe(false);
    expect(await stored()).toMatchObject({ confirmation: "cancelled", applying: false });
  });

  it("leaves a step that was answered while the next turn was being saved", async () => {
    const createdAt = new Date("2026-12-02T10:01:00Z");

    await cancellingTheStep(() =>
      repo.saveTurn({
        companyId,
        ownerUserId,
        conversationId,
        createConversation: false,
        message: {
          id: randomUUID(),
          position: 2,
          kind: "request",
          text: "outra coisa",
          viewAtSend: defaultSearch,
          turnInput: "Bloco + Pedido",
          createdAt,
        },
        run: {
          id: randomUUID(),
          position: 1,
          modelMessages: [],
          outcome: "completed",
          reply: "Feito.",
          createdAt,
        },
        steps: [],
        usageDay: DAY,
        claimUntil: claim,
      }),
    );

    expect((await stored())?.confirmation).toBe("cancelled");
  });
});
