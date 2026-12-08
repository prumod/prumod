import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";

// Migration contract (review fix A): what deleting a conversation message does to the context
// items linked to it is a rule of the migrated schema, and both repository adapters rely on it.
// The comment that a message's reply wrote goes with that message (CASCADE). An item that a
// message sent returns to unsent when that message is deleted (SET NULL), and is never deleted
// with it. The test reads the rule from the schema the migrations make, so a migration that
// changes either rule fails here, not only in a Reverter scenario.

let database: DisposableDatabase;

beforeAll(async () => {
  database = await createDisposableDatabase();
}, 60_000);

afterAll(async () => {
  await database.close();
});

/** The ON DELETE rule of the foreign key from a context_item column to conversation_message. */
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
    // state verification
    expect(await onDeleteRuleOf("written_in_message_id")).toEqual(["CASCADE"]);
  });

  it("only unlink the item from the message that sent it (sent_with_message_id: SET NULL)", async () => {
    // state verification
    expect(await onDeleteRuleOf("sent_with_message_id")).toEqual(["SET NULL"]);
  });
});
