export const collectionFailureReasons = [
  "feedUnavailable",
  "anuncioUnavailable",
  "anuncioUnreadable",
  "schemaBehind",
  "unexpected",
] as const;

export type CollectionFailureReason = (typeof collectionFailureReasons)[number];

const safeClassName = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const sqlStateCode = /^[0-9A-Z]{5}$/;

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

type CollectionFailed = {
  event: "collection_failed";
  reason: CollectionFailureReason;
  errorClass?: string;
  sqlState?: string;
};

/**
 * The `collection_failed` event as one JSON log line. It carries only the event name, a reason
 * from a closed list and, for an unexpected error, that error's class name and SQLSTATE: never
 * anúncio content, links, error messages, SQL parameters or credentials. A thrown value that is
 * not an Error adds nothing.
 */
export function collectionFailedEvent(
  reason: CollectionFailureReason,
  error?: Error | null,
): string {
  const event: CollectionFailed = { event: "collection_failed", reason };

  if (error) {
    const sqlState = sqlStateOf(error);

    if (safeClassName.test(error.constructor.name)) event.errorClass = error.constructor.name;

    if (sqlState !== null) event.sqlState = sqlState;
  }

  return JSON.stringify(event);
}
