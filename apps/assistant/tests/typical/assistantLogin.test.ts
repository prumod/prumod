import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@prumod/db";
import type { Database } from "@prumod/db";
import { giveAssistantLogin } from "@prumod/db/roleLogins";
import { createDisposableDatabase } from "../support/disposableDatabase.ts";
import type { DisposableDatabase } from "../support/disposableDatabase.ts";

// Each stage of the assistant origin signs in as its own login. The deploy creates it, as the
// database owner, a member of cairn_assistant: a stage reads what cairn_assistant reads and nothing
// more, and a stage's login is not the other stage's.

const stages = [
  ["assistant_testing", "testing-login-password-0123456789-abcdef"],
  ["assistant_production", "production-login-password-0123456789-abcd"],
] as const;

let database: DisposableDatabase;
let owner: Database;

beforeAll(async () => {
  database = await createDisposableDatabase();
  owner = createDb({ DATABASE_URL: database.urlAs() });

  await Promise.all(stages.map(([role, password]) => giveAssistantLogin(owner, role, password)));
});

afterAll(async () => {
  await database?.close();
});

const signedInAs = (role: string, password: string) => {
  const url = new URL(database.urlAs());

  url.username = role;
  url.password = password;

  return createDb({ DATABASE_URL: url.toString() });
};

// The message of a failure and of its cause, where the driver wraps the database's error.
const refusal = async (db: Database, statement: string) => {
  try {
    await db.execute(sql.raw(statement));
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;

    return [error, cause].map((e) => (e instanceof Error ? e.message : "")).join(" ");
  }

  return undefined;
};

describe.each(stages)("the %s login", (role, password) => {
  it("reads the columns cairn_assistant reads", async () => {
    const db = signedInAs(role, password);

    expect(await refusal(db, `SELECT "id", "expiresAt", "userId" FROM "session" LIMIT 1`)).toBe(
      undefined,
    );
  });

  it("cannot read a column or a table outside cairn_assistant's grants", async () => {
    const db = signedInAs(role, password);

    expect(await refusal(db, `SELECT "token" FROM "session" LIMIT 1`)).toMatch(/permission denied/);
    expect(await refusal(db, `SELECT 1 FROM "account" LIMIT 1`)).toMatch(/permission denied/);
  });

  it("cannot write", async () => {
    const db = signedInAs(role, password);

    expect(await refusal(db, `DELETE FROM "session"`)).toMatch(/permission denied/);
  });

  it("does not sign in with the other stage's password", async () => {
    const other = stages.find(([name]) => name !== role)?.[1] ?? "";
    const db = signedInAs(role, other);

    expect(await refusal(db, `SELECT 1`)).toMatch(/password authentication failed/);
  });

  it("is given its login again with the same password without error", async () => {
    await expect(giveAssistantLogin(owner, role, password)).resolves.toBeUndefined();
  });
});

describe("giveAssistantLogin", () => {
  it("refuses a role that is not an assistant stage login", async () => {
    // SAFETY: the type refuses a name that is not an assistant login, and the test passes one on purpose to prove the runtime check.
    await expect(giveAssistantLogin(owner, "cairn_web" as never, stages[0][1])).rejects.toThrow(
      "Not an assistant login role.",
    );
  });
});
