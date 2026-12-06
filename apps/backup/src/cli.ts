import { fileURLToPath } from "node:url";

/** The repository's migration history: the folder the deploy applies, which the manifest's last migration names. */
export const defaultMigrationsFolder = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

/** A required environment variable. Its value is a secret, so the error never quotes it. */
export function requireEnv(name: string): string {
  const value = process.env[name];

  if (value === undefined || value === "") throw new Error(`${name} is not set.`);

  return value;
}

export function requireOption(value: string | undefined, flag: string): string {
  if (value === undefined || value === "") throw new Error(`${flag} is required.`);

  return value;
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Prints a failure's message and sets the exit code. Messages here never include a secret. */
export function exitWithError(message: string): void {
  console.error(message);
  process.exitCode = 1;
}
