import type { Database } from "@prumod/db";
import { eq } from "drizzle-orm";
import { extractText, getDocumentProxy } from "unpdf";
import type { AnuncioRead } from "../domain/anuncio";
import { FeedUnavailable } from "../domain/anuncio.source";
import type { AnuncioSource, FeedItem, FeedListing } from "../domain/anuncio.source";
import type { Clock } from "../domain/clock";
import { parseAnuncioText } from "./anuncioText";
import { parseFeed } from "./feed";
import { feedCursorTable } from "./feedCursorTable";

export type DiarioDaRepublicaConfig = {
  /** The Parte L feed, https://files.diariodarepublica.pt/rss/serie2&parte=l.xml in production. */
  readonly feedUrl: string;
  /** Feed attempts in one run: the first and two retries (design #154). */
  readonly feedAttempts: number;
  /** The wait between feed attempts: 5 minutes in production. */
  readonly retryDelayMs: number;
  readonly requestTimeoutMs: number;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The Diário da República's Parte L: today's items from the RSS feed, asked with a conditional GET
 * so an unchanged feed costs one 304, and each anúncio from its PDF, of which only the text is
 * read and nothing is kept. The feed cursor moves only when a run confirms its listing.
 */
export class DiarioDaRepublicaSource implements AnuncioSource {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly config: DiarioDaRepublicaConfig,
  ) {}

  async listToday(): Promise<FeedListing> {
    const { feedUrl } = this.config;

    const [cursor] = await this.db
      .select()
      .from(feedCursorTable)
      .where(eq(feedCursorTable.feedUrl, feedUrl))
      .limit(1);

    const headers: Record<string, string> = {};

    if (cursor?.etag) headers["If-None-Match"] = cursor.etag;

    if (cursor?.lastModified) headers["If-Modified-Since"] = cursor.lastModified;

    const response = await this.fetchFeed(headers);

    if (response.status === 304 && cursor !== undefined)
      return {
        publicationDate: cursor.feedDate,
        items: [],
        confirm: async () => {
          await this.db
            .update(feedCursorTable)
            .set({ checkedAt: this.clock.now() })
            .where(eq(feedCursorTable.feedUrl, feedUrl));
        },
      };

    let feed;

    try {
      feed = parseFeed(await response.text(), new URL(feedUrl).origin);
    } catch {
      throw new FeedUnavailable("the feed could not be read");
    }

    const next = {
      feedUrl,
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
      feedDate: feed.publicationDate,
    };

    return {
      ...feed,
      confirm: async () => {
        const checkedAt = this.clock.now();

        await this.db
          .insert(feedCursorTable)
          .values({ ...next, checkedAt })
          .onConflictDoUpdate({
            target: feedCursorTable.feedUrl,
            set: { ...next, checkedAt },
          });
      },
    };
  }

  async read(item: FeedItem): Promise<AnuncioRead> {
    let bytes: Uint8Array;

    try {
      const response = await fetch(item.link, {
        signal: AbortSignal.timeout(this.config.requestTimeoutMs),
      });

      if (!response.ok) return { kind: "unreadable", reason: "downloadFailed" };

      bytes = new Uint8Array(await response.arrayBuffer());
    } catch {
      return { kind: "unreadable", reason: "downloadFailed" };
    }

    let text: string;

    try {
      const pdf = await getDocumentProxy(bytes);

      text = (await extractText(pdf, { mergePages: true })).text;
    } catch {
      return { kind: "unreadable", reason: "unreadablePdf" };
    }

    try {
      return parseAnuncioText(text, item);
    } catch {
      return { kind: "unreadable", reason: "unparseableText" };
    }
  }

  private async fetchFeed(headers: Record<string, string>): Promise<Response> {
    const { feedUrl, feedAttempts, retryDelayMs, requestTimeoutMs } = this.config;
    let failure = "no attempt";

    for (let attempt = 1; attempt <= feedAttempts; attempt += 1) {
      if (attempt > 1) await wait(retryDelayMs);

      try {
        const response = await fetch(feedUrl, {
          headers,
          signal: AbortSignal.timeout(requestTimeoutMs),
        });

        if (response.status === 200 || response.status === 304) return response;

        failure = `HTTP ${response.status}`;
      } catch {
        failure = "no response";
      }
    }

    throw new FeedUnavailable(failure);
  }
}
