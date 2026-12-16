import { sql } from "drizzle-orm";
import type { Database } from "./index";

/** The rows of the people of a database, and the content they wrote that would stay without them. */
export type AccountCounts = {
  user: number;
  session: number;
  account: number;
  verification: number;
  user_access: number;
  /** Conversations and context items keep their rows when their person goes (owner set to null). */
  conversation: number;
  context_item: number;
};

/** How many rows each table that holds a person has. */
export async function accountCounts(db: Database): Promise<AccountCounts> {
  const { rows } = await db.execute<Record<keyof AccountCounts, string>>(sql`
    SELECT
      (SELECT count(*) FROM "user")::text AS "user",
      (SELECT count(*) FROM session)::text AS session,
      (SELECT count(*) FROM account)::text AS account,
      (SELECT count(*) FROM verification)::text AS verification,
      (SELECT count(*) FROM user_access)::text AS user_access,
      (SELECT count(*) FROM conversation)::text AS conversation,
      (SELECT count(*) FROM context_item)::text AS context_item`);

  const [found] = rows;

  if (!found) throw new Error("The counts query returned no row.");

  return {
    user: Number(found.user),
    session: Number(found.session),
    account: Number(found.account),
    verification: Number(found.verification),
    user_access: Number(found.user_access),
    conversation: Number(found.conversation),
    context_item: Number(found.context_item),
  };
}

/**
 * Deletes every person: their sessions, Google accounts, pending verifications, accesses and
 * person rows, in one batch, so a failure deletes nothing. Rows that reference a person with
 * ON DELETE CASCADE go with them (their assistant preferences and usage); conversations and
 * context items stay, with no owner. Run it only through `scripts/deleteAccounts.ts`.
 */
export async function deleteAccounts(db: Database) {
  await db.batch([
    db.execute(sql`DELETE FROM session`),
    db.execute(sql`DELETE FROM account`),
    db.execute(sql`DELETE FROM verification`),
    db.execute(sql`DELETE FROM user_access`),
    db.execute(sql`DELETE FROM "user"`),
  ]);
}
