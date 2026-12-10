import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@prumod/db";
import type { Database } from "@prumod/db";
import { createDisposableDatabase } from "../support/disposableDatabase.ts";
import type { DisposableDatabase } from "../support/disposableDatabase.ts";

// The role the assistant connects as: it reads the columns its checks use and nothing else. The
// grants test in apps/collector lists the privileges; this one shows what the role can and cannot do.

let database: DisposableDatabase;
let assistant: Database;

beforeAll(async () => {
  database = await createDisposableDatabase();
  assistant = createDb({ DATABASE_URL: database.urlAs("cairn_assistant") });
});

afterAll(async () => {
  await database?.close();
});

// The message of a failure and of its cause, where the driver wraps the database's error.
const refusal = async (statement: string) => {
  try {
    await assistant.execute(sql.raw(statement));
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;

    return [error, cause].map((e) => (e instanceof Error ? e.message : "")).join(" ");
  }

  return undefined;
};

describe("the cairn_assistant role", () => {
  it.each([
    [`SELECT "id", "expiresAt", "userId" FROM "session" LIMIT 1`],
    [`SELECT "id" FROM "user" LIMIT 1`],
    [`SELECT "user_id", "company_id", "status" FROM "user_access" LIMIT 1`],
    [
      `SELECT "id", "company_id", "owner_user_id", "created_at", "updated_at" FROM "conversation" LIMIT 1`,
    ],
  ])("reads its columns: %s", async (statement) => {
    expect(await refusal(statement)).toBeUndefined();
  });

  it.each([
    [`SELECT "token" FROM "session" LIMIT 1`],
    [`SELECT "ipAddress" FROM "session" LIMIT 1`],
    [`SELECT * FROM "session" LIMIT 1`],
    [`SELECT "email" FROM "user" LIMIT 1`],
    [`SELECT "administrator" FROM "user_access" LIMIT 1`],
  ])("cannot read a column outside its grants: %s", async (statement) => {
    expect(await refusal(statement)).toMatch(/permission denied/);
  });

  it("cannot read a table outside its grants", async () => {
    expect(await refusal(`SELECT 1 FROM "account" LIMIT 1`)).toMatch(/permission denied/);
    expect(await refusal(`SELECT 1 FROM "company" LIMIT 1`)).toMatch(/permission denied/);
  });

  it.each([
    [`INSERT INTO "conversation" ("company_id") VALUES (gen_random_uuid())`],
    [`INSERT INTO "user_access" ("user_id") VALUES ('x')`],
    [`UPDATE "session" SET "ipAddress" = 'x'`],
    [`UPDATE "user" SET "name" = 'x'`],
    [`DELETE FROM "conversation"`],
    [`DELETE FROM "user_access"`],
  ])("cannot write: %s", async (statement) => {
    expect(await refusal(statement)).toMatch(/permission denied/);
  });

  // The test template gives cairn_assistant a login in the test cluster, so only inheritance is checked.
  it("does not inherit the privileges of the roles it belongs to", async () => {
    const { rows } = await database.admin.query(
      `SELECT rolinherit FROM pg_roles WHERE rolname = 'cairn_assistant'`,
    );

    expect(rows).toEqual([{ rolinherit: false }]);
  });

  it("is not a superuser", async () => {
    const { rows } = await database.admin.query(
      `SELECT rolsuper, rolcreaterole, rolcreatedb, rolbypassrls FROM pg_roles WHERE rolname = 'cairn_assistant'`,
    );

    expect(rows).toEqual([
      { rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolbypassrls: false },
    ]);
  });
});
