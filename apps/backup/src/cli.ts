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
