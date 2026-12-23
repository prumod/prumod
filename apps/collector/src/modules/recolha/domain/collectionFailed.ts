import { sqlStateOf } from "@prumod/shared/log";

export const collectionFailureReasons = [
  "feedUnavailable",
  "anuncioUnavailable",
  "anuncioUnreadable",
  "schemaBehind",
  "unexpected",
] as const;

export type CollectionFailureReason = (typeof collectionFailureReasons)[number];

const safeClassName = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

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
