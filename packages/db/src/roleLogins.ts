import { sql } from "drizzle-orm";
import type { Database } from "./index";

/**
 * The program roles that sign in. The migration `20261202170543_database_roles` creates them
 * without a login; each managed stage gives them one here, as the database owner, never through
 * the Neon API, which would make them members of `neon_superuser`.
 */
export const loginRoles = ["cairn_web", "cairn_collector"] as const;

export type LoginRole = (typeof loginRoles)[number];

/**
 * The assistant origin's logins, one per stage. Unlike the program roles above, the migration does
 * not create them: it creates only `cairn_assistant`, without a login, and a role is cluster-wide, so
 * a login on it would be shared by every stage. Each stage's deploy creates its own login here, a
 * member of `cairn_assistant`, so the stage reads exactly what that role reads.
 */
export const assistantLoginRoles = ["assistant_testing", "assistant_production"] as const;

export type AssistantLoginRole = (typeof assistantLoginRoles)[number];

// ALTER ROLE takes no bind parameters, so the password is part of the statement. Only a long
// password of letters, digits and hyphens is accepted: it needs no quoting, and it has far more
// than the 60 bits of entropy Neon asks of a role created by SQL.
const strongPassword = /^[A-Za-z0-9-]{32,128}$/;

/** The role's password, or a RangeError that names the role and never quotes the value. */
export function checkedPassword(role: LoginRole | AssistantLoginRole, password: string): string {
  if (!strongPassword.test(password))
    throw new RangeError(`The ${role} password must be 32 to 128 letters, digits or hyphens.`);

  return password;
}

/** Lets the role sign in with the password. Running it again with the same password changes nothing. */
export async function giveRoleLogin(db: Database, role: LoginRole, password: string) {
  if (!loginRoles.includes(role)) throw new RangeError("Not a login role.");

  await db.execute(
    sql.raw(`ALTER ROLE ${role} LOGIN PASSWORD '${checkedPassword(role, password)}'`),
  );
}

/**
 * Creates the stage's login if it does not exist, lets it sign in with the password, and makes it a
 * member of `cairn_assistant`. Running it again with the same password changes nothing. The password
 * is checked first, so a refused password leaves no half-made role.
 */
export async function giveAssistantLogin(
  db: Database,
  role: AssistantLoginRole,
  password: string,
) {
  if (!assistantLoginRoles.includes(role)) throw new RangeError("Not an assistant login role.");

  const checked = checkedPassword(role, password);

  await db.execute(
    sql.raw(
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN CREATE ROLE ${role} LOGIN; END IF; END $$`,
    ),
  );
  await db.execute(sql.raw(`ALTER ROLE ${role} LOGIN PASSWORD '${checked}'`));
  await db.execute(sql.raw(`GRANT cairn_assistant TO ${role}`));
}
