import { sql } from "drizzle-orm";
import type { Database } from "./index";

/**
 * The program roles that sign in. The migration `20261202170543_database_roles` creates them
 * without a login; each managed stage gives them one here, as the database owner, never through
 * the Neon API, which would make them members of `neon_superuser`.
 */
export const loginRoles = ["cairn_web", "cairn_collector"] as const;

export type LoginRole = (typeof loginRoles)[number];

// ALTER ROLE takes no bind parameters, so the password is part of the statement. Only a long
// password of letters, digits and hyphens is accepted: it needs no quoting, and it has far more
// than the 60 bits of entropy Neon asks of a role created by SQL.
const strongPassword = /^[A-Za-z0-9-]{32,128}$/;

/** The role's password, or a RangeError that names the role and never quotes the value. */
export function checkedPassword(role: LoginRole, password: string): string {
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
