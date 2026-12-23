export type ListingStatus = "loading" | "failed" | "shown";

export function listingStatusOf(query: {
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly data: unknown;
}): ListingStatus {
  if (query.isPending) return "loading";

  return query.isError && query.data === undefined ? "failed" : "shown";
}
