/** What the discovery page shows for the listing query. */
export type ListingStatus = "loading" | "failed" | "shown";

/**
 * The listing's status for the page. A read that fails while the page still holds the list it
 * showed (a refresh after a request the assistant settled, review E2, finding 1) keeps that list:
 * the error replaces the page only when there is nothing to show, because it would otherwise take
 * the assistant panel with the person's draft and the notice of a refusal down with it.
 */
export function listingStatusOf(query: {
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly data: unknown;
}): ListingStatus {
  if (query.isPending) return "loading";

  return query.isError && query.data === undefined ? "failed" : "shown";
}
