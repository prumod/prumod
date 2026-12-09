import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";

// Migration contract (review E, finding 4): a step that is `applying` (a confirmed change whose write
// may not have finished) is always `confirmed`. A NULL confirmation is not `confirmed`, so the schema
// itself must refuse the pair, on insert and on update: the check must not pass on NULL.

let database: DisposableDatabase;

beforeAll(async () => {
  database = await createDisposableDatabase();
}, 60_000);

afterAll(async () => {
  await database.close();
});

/** A company, its person, a conversation with one message and one run; returns the run's id. */
async function seedRun(): Promise<string> {
  const companyId = randomUUID();
  const userId = `user-${randomUUID()}`;
  const conversationId = randomUUID();
  const messageId = randomUUID();
  const runId = randomUUID();

  await database.admin.query(
    `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
     VALUES ($1, 'Empresa', 'Rua', 'Leiria', 39.7436, -8.8071, 50)`,
    [companyId],
  );
  await database.admin.query(
    `INSERT INTO "user" (id, name, email, "emailVerified")
     VALUES ($1, 'Ana', $2, true)`,
    [userId, `${userId}@exemplo.test`],
  );
  await database.admin.query(
    `INSERT INTO conversation (id, company_id, owner_user_id) VALUES ($1, $2, $3)`,
    [conversationId, companyId, userId],
  );
  await database.admin.query(
    `INSERT INTO conversation_message (id, conversation_id, position, kind, text, view_at_send, turn_input)
     VALUES ($1, $2, 1, 'request', 'Pedido', '{}'::jsonb, 'Bloco')`,
    [messageId, conversationId],
  );
  await database.admin.query(
    `INSERT INTO assistant_run (id, message_id, position, model_messages, outcome, reply)
     VALUES ($1, $2, 1, '[]'::jsonb, 'completed', 'Feito.')`,
    [runId, messageId],
  );

  return runId;
}

type StepValues = {
  readonly confirmation: string | null;
  readonly applying: boolean;
  readonly outcome?: string | null;
  readonly refusedByGuard?: boolean;
};

/** Inserts one data step of the run with the given answer columns. */
async function insertStep(runId: string, values: StepValues) {
  await database.admin.query(
    `INSERT INTO assistant_step
       (id, run_id, position, action, kind, input, outcome, effect, confirmation, applying, refused_by_guard)
     VALUES ($1, $2, 1, 'updateCompanyProfile', 'data', '{}'::jsonb, $3, 'Efeito', $4, $5, $6)`,
    [
      randomUUID(),
      runId,
      values.outcome === undefined ? "awaitingConfirmation" : values.outcome,
      values.confirmation,
      values.applying,
      values.refusedByGuard ?? false,
    ],
  );
}

describe("the checks of assistant_step (review E, finding 4)", () => {
  it("refuses an applying step with no confirmation, on insert", async () => {
    const runId = await seedRun();

    // result verification: PostgreSQL's check violation names the check
    await expect(insertStep(runId, { confirmation: null, applying: true })).rejects.toMatchObject({
      code: "23514",
      constraint: "assistant_step_applying_check",
    });
  });

  it("refuses an applying step with no confirmation, on update", async () => {
    const runId = await seedRun();

    await insertStep(runId, { confirmation: null, applying: false });

    // result verification
    await expect(
      database.admin.query(`UPDATE assistant_step SET applying = true WHERE run_id = $1`, [runId]),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "assistant_step_applying_check",
    });
  });

  it("accepts an applying step whose confirmation is confirmed", async () => {
    const runId = await seedRun();

    // result verification: the pair the recordAnswer intent writes is valid
    await expect(
      insertStep(runId, { confirmation: "confirmed", applying: true }),
    ).resolves.toBeUndefined();
  });

  it("refuses a refused-by-guard step whose outcome is not refused", async () => {
    const runId = await seedRun();

    // result verification
    await expect(
      insertStep(runId, {
        confirmation: null,
        applying: false,
        outcome: "applied",
        refusedByGuard: true,
      }),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "assistant_step_refused_by_guard_check",
    });
  });

  it("refuses a step with no outcome, so the refused-by-guard check has no NULL to pass on", async () => {
    const runId = await seedRun();

    // result verification: outcome is NOT NULL, so NULL is refused by the column itself
    await expect(
      insertStep(runId, {
        confirmation: null,
        applying: false,
        outcome: null,
        refusedByGuard: true,
      }),
    ).rejects.toMatchObject({ code: "23502" });
  });
});
