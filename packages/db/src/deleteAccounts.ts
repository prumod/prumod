import { sql } from "drizzle-orm";
import type { Database } from "./index";

export type AccountCounts = {
  user: number;
  session: number;
  account: number;
  verification: number;
  user_access: number;
  conversation: number;
  context_item: number;
};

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

export async function deleteAccounts(db: Database) {
  await db.batch([
    db.execute(sql`DELETE FROM context_item`),
    db.execute(sql`DELETE FROM conversation`),
    db.execute(sql`DELETE FROM session`),
    db.execute(sql`DELETE FROM account`),
    db.execute(sql`DELETE FROM verification`),
    db.execute(sql`DELETE FROM user_access`),
    db.execute(sql`DELETE FROM "user"`),
  ]);
}
