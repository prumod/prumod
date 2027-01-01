export type LogFields = Readonly<
  Record<string, string | number | boolean | null | undefined | readonly string[]>
>;

const REDACTED = "[REDACTED]";

const sensitiveFieldNames = new Set([
  "apikey",
  "authorization",
  "body",
  "cookie",
  "email",
  "password",
  "payload",
  "privatekey",
  "secret",
  "token",
]);

function isSensitiveField(name: string): boolean {
  const normalized = name.replaceAll(/[^a-zA-Z0-9]/g, "").toLowerCase();

  return [...sensitiveFieldNames].some(
    (sensitive) =>
      normalized === sensitive ||
      normalized.startsWith(sensitive) ||
      normalized.endsWith(sensitive),
  );
}

function redactFields(fields: LogFields): LogFields {
  return Object.fromEntries(
    Object.entries(fields).map(([name, value]) => [
      name,
      isSensitiveField(name) ? REDACTED : value,
    ]),
  );
}

export class Log {
  private readonly context: LogFields;

  constructor(context: LogFields = {}) {
    this.context = redactFields(context);
  }

  info(event: string, fields: LogFields = {}): void {
    console.log(this.line(event, fields));
  }

  warn(event: string, fields: LogFields = {}): void {
    console.warn(this.line(event, fields));
  }

  error(event: string, fields: LogFields = {}): void {
    console.error(this.line(event, fields));
  }

  private line(event: string, fields: LogFields): string {
    return JSON.stringify({ event, ...this.context, ...redactFields(fields) });
  }
}

const safeClassName = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

const sqlStateCode = /^(?=.*\d)[0-9A-Z]{5}$/;

type DriverError = Error & { readonly code?: string };

export function sqlStateOf(error: Error): string | null {
  let current: DriverError | undefined = error;

  for (let depth = 0; depth < 5 && current !== undefined; depth += 1) {
    if (current.code !== undefined && sqlStateCode.test(current.code)) return current.code;

    current = current.cause instanceof Error ? current.cause : undefined;
  }

  return null;
}

function classNameOf(error: Error): string {
  return (
    [error.name, error.constructor.name].find(
      (name) => name !== "Error" && safeClassName.test(name),
    ) ?? "Error"
  );
}

export type ErrorDescription = {
  readonly errorClass: string;
  readonly causeClass?: string;
  readonly sqlState?: string;
};

export function describeError(cause: unknown): ErrorDescription {
  if (!(cause instanceof Error)) return { errorClass: "unknown" };

  return {
    errorClass: classNameOf(cause),
    causeClass: cause.cause instanceof Error ? classNameOf(cause.cause) : undefined,
    sqlState: sqlStateOf(cause) ?? undefined,
  };
}
