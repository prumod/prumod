import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";

let database: DisposableDatabase;

beforeAll(async () => {
  database = await createDisposableDatabase();
}, 60_000);

afterAll(async () => {
  await database.close();
});

async function onDeleteRuleOf(column: string) {
  const found = await database.admin.query<{ rule: string }>(
    `SELECT CASE c.confdeltype
              WHEN 'c' THEN 'CASCADE'
              WHEN 'n' THEN 'SET NULL'
              WHEN 'a' THEN 'NO ACTION'
              WHEN 'r' THEN 'RESTRICT'
              WHEN 'd' THEN 'SET DEFAULT'
            END AS rule
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f'
        AND c.conrelid = 'context_item'::regclass
        AND c.confrelid = 'conversation_message'::regclass
        AND a.attname = $1`,
    [column],
  );

  return found.rows.map((row) => row.rule);
}

describe("the foreign keys from context_item to conversation_message", () => {
  it("delete the item with the message that wrote it (written_in_message_id: CASCADE)", async () => {
    expect(await onDeleteRuleOf("written_in_message_id")).toEqual(["CASCADE"]);
  });

  it("only unlink the item from the message that sent it (sent_with_message_id: SET NULL)", async () => {
    expect(await onDeleteRuleOf("sent_with_message_id")).toEqual(["SET NULL"]);
  });
});
