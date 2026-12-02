export const collectionFailureReasons = ["feedUnavailable", "schemaBehind", "unexpected"] as const;

export type CollectionFailureReason = (typeof collectionFailureReasons)[number];

/**
 * The `collection_failed` event as one JSON log line. It carries only the event name and a reason
 * from a closed list: never anúncio content, links, error messages or credentials.
 */
export function collectionFailedEvent(reason: CollectionFailureReason): string {
  return JSON.stringify({ event: "collection_failed", reason });
}
