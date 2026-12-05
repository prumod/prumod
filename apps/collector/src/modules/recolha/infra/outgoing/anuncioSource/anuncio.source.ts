import type { AnuncioRead } from "../../../domain/anuncio";

/** One item of the day's feed. */
export type FeedItem = {
  /** The IdIncm, taken from the PDF link. */
  readonly identificacao: string;
  readonly link: string;
  /** The feed's day, YYYY-MM-DD. */
  readonly publicationDate: string;
};

export type FeedListing = {
  /** The day the feed lists, YYYY-MM-DD. */
  readonly publicationDate: string;
  /** Empty when the feed did not change since the last confirmed listing. */
  readonly items: readonly FeedItem[];
  /**
   * Called once every item is stored, so the next run asks the source only for what changed.
   * A run that fails before it calls this sees the same items again.
   */
  confirm(): Promise<void>;
};

/** The source could not list today's items, after its own retries. */
export class FeedUnavailable extends Error {
  constructor(detail: string) {
    super("The anúncio feed is unavailable: " + detail);
  }
}

/** Where anúncios come from: the Diário da República, or a fixture in tests. */
export interface AnuncioSource {
  /** Today's items. Throws FeedUnavailable when the source cannot be reached. */
  listToday(): Promise<FeedListing>;
  /** Reads one item. Never throws for an item it cannot read: that is an `unreadable` result. */
  read(item: FeedItem): Promise<AnuncioRead>;
}
