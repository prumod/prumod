/** What a line may carry besides its event name: ids, codes, counts and class names, never content. */
export type LogFields = Readonly<
  Record<string, string | number | boolean | null | undefined | readonly string[]>
>;

/**
 * Writes one JSON object per line, with the event name first and the log's own context (such as the
 * request's id) on every line. It does not redact: a caller passes an error through `describeError`,
 * never its message, which can quote SQL parameters, credentials or what a person wrote.
 */
export class Log {
  constructor(private readonly context: LogFields = {}) {}

  /** Something worth counting that went as planned. */
  info(event: string, fields: LogFields = {}): void {
    console.log(this.line(event, fields));
  }

  /** Something refused or degraded that needs no repair by itself. */
  warn(event: string, fields: LogFields = {}): void {
    console.warn(this.line(event, fields));
  }

  /** A failure somebody has to look at. */
  error(event: string, fields: LogFields = {}): void {
    console.error(this.line(event, fields));
  }

  private line(event: string, fields: LogFields): string {
    return JSON.stringify({ event, ...this.context, ...fields });
  }
}

const safeClassName = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

/** Every SQLSTATE holds a digit, which tells it from a five-letter system code such as `EPIPE`. */
const sqlStateCode = /^(?=.*\d)[0-9A-Z]{5}$/;

/** A driver error (NeonDbError, pg's DatabaseError) carries the SQLSTATE in `code`. */
type DriverError = Error & { readonly code?: string };

/** The PostgreSQL SQLSTATE of an error or of one of its causes; null when none carries one. */
export function sqlStateOf(error: Error): string | null {
  let current: DriverError | undefined = error;

  for (let depth = 0; depth < 5 && current !== undefined; depth += 1) {
    if (current.code !== undefined && sqlStateCode.test(current.code)) return current.code;

    current = current.cause instanceof Error ? current.cause : undefined;
  }

  return null;
}

/** The error's own name, or its class when it kept the default name. */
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

/** What a log may say about a thrown value: its class, its cause's class and the SQLSTATE. */
export function describeError(cause: unknown): ErrorDescription {
  if (!(cause instanceof Error)) return { errorClass: "unknown" };

  return {
    errorClass: classNameOf(cause),
    causeClass: cause.cause instanceof Error ? classNameOf(cause.cause) : undefined,
    sqlState: sqlStateOf(cause) ?? undefined,
  };
}
