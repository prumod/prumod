import type { AnuncioRead } from "../../../domain/anuncio";
import type { AnuncioSource, FeedItem, FeedListing } from "./anuncio.source";
import { FeedUnavailable } from "./anuncio.source";

export class FixtureAnuncioSource implements AnuncioSource {
  private readonly published = new Map<string, { item: FeedItem; read: AnuncioRead }>();
  private readonly reads = new Map<string, number>();
  private unavailable = false;
  private listingError: Error | null = null;
  private readonly readErrors = new Map<string, Error>();

  constructor(private readonly publicationDate: string) {}

  publish(identificacao: string, read: AnuncioRead) {
    this.published.set(identificacao, {
      item: {
        identificacao,
        link: `https://files.diariodarepublica.pt/cp_hora/fixture/${identificacao}.pdf`,
        publicationDate: this.publicationDate,
      },
      read,
    });
  }

  stopAnswering() {
    this.unavailable = true;
  }

  failListingWith(error: Error) {
    this.listingError = error;
  }

  failReadingWith(identificacao: string, error: Error | null) {
    if (error === null) this.readErrors.delete(identificacao);
    else this.readErrors.set(identificacao, error);
  }

  readCount(identificacao: string) {
    return this.reads.get(identificacao) ?? 0;
  }

  linkOf(identificacao: string) {
    const published = this.published.get(identificacao);

    if (published === undefined) throw new Error("The fixture never published " + identificacao);

    return published.item.link;
  }

  async listToday(): Promise<FeedListing> {
    if (this.listingError !== null) throw this.listingError;

    if (this.unavailable) throw new FeedUnavailable("the fixture stopped answering");

    return {
      publicationDate: this.publicationDate,
      items: [...this.published.values()].map((entry) => entry.item),
      confirm: async () => {},
    };
  }

  async read(item: FeedItem): Promise<AnuncioRead> {
    const failure = this.readErrors.get(item.identificacao);

    if (failure !== undefined) throw failure;

    const published = this.published.get(item.identificacao);

    if (published === undefined) return { kind: "unreadable", reason: "notFound" };

    this.reads.set(item.identificacao, this.readCount(item.identificacao) + 1);

    return published.read;
  }
}
