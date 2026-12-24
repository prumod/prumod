import { sql } from "drizzle-orm";
import type { Database } from "./index";

export const loginRoles = ["cairn_web", "cairn_collector", "cairn_backup"] as const;

export type LoginRole = (typeof loginRoles)[number];

export const assistantLoginRoles = ["assistant_testing", "assistant_production"] as const;

export type AssistantLoginRole = (typeof assistantLoginRoles)[number];

const strongPassword = /^[A-Za-z0-9-]{32,128}$/;

export function checkedPassword(role: LoginRole | AssistantLoginRole, password: string): string {
  if (!strongPassword.test(password))
    throw new RangeError(`The ${role} password must be 32 to 128 letters, digits or hyphens.`);

  return password;
}

export async function giveRoleLogin(db: Database, role: LoginRole, password: string) {
  if (!loginRoles.includes(role)) throw new RangeError("Not a login role.");

  await db.execute(
    sql.raw(`ALTER ROLE ${role} LOGIN PASSWORD '${checkedPassword(role, password)}'`),
  );
}

export async function giveAssistantLogin(db: Database, role: AssistantLoginRole, password: string) {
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
