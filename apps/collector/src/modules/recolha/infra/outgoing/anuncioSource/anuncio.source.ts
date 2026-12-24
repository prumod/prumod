import type { AnuncioRead } from "../../../domain/anuncio";

export type FeedItem = {
  readonly identificacao: string;
  readonly link: string;
  readonly publicationDate: string;
};

export type FeedListing = {
  readonly publicationDate: string;
  readonly items: readonly FeedItem[];
  confirm(): Promise<void>;
};

export class FeedUnavailable extends Error {
  constructor(detail: string) {
    super("The anúncio feed is unavailable: " + detail);
  }
}

export interface AnuncioSource {
  listToday(): Promise<FeedListing>;
  read(item: FeedItem): Promise<AnuncioRead>;
}
