import type { Database } from "@prumod/db";
import { eq } from "drizzle-orm";
import { extractText, getDocumentProxy } from "unpdf";
import type { AnuncioRead } from "../../../domain/anuncio";
import { FeedUnavailable } from "./anuncio.source";
import type { AnuncioSource, FeedItem, FeedListing } from "./anuncio.source";
import type { Clock } from "../../../domain/clock";
import { parseAnuncioText, unreadableReason } from "./anuncioText";
import { parseFeed } from "./feed";
import { feedCursorTable } from "../drizzle/feedCursorTable";

export type DiarioDaRepublicaConfig = {
  /** The Parte L feed, https://files.diariodarepublica.pt/rss/serie2&parte=l.xml in production. */
  readonly feedUrl: string;
  /** Feed attempts in one run: the first and two retries (design #154). */
  readonly feedAttempts: number;
  /** The wait between feed attempts: 5 minutes in production. */
  readonly retryDelayMs: number;
  /** One feed request, body included. */
  readonly requestTimeoutMs: number;
  /**
   * Attempts for one PDF; only a 429, a 5xx, a dropped connection or a timeout is tried again, and
   * a PDF that fails so on every attempt is left for the next run.
   */
  readonly pdfAttempts: number;
  /**
   * The wait before a PDF's second attempt; it doubles before each later one. A Retry-After on a
   * 429 or 503 replaces it, up to 30 seconds.
   */
  readonly pdfRetryDelayMs: number;
  /** The pause before each PDF request after the first, to spare the Diário da República. */
  readonly pdfPauseMs: number;
  /** One PDF request, body included. */
  readonly pdfTimeoutMs: number;
  readonly maxFeedBytes: number;
  readonly maxPdfBytes: number;
};

/** Names the project and its public repository, and nothing about who runs it. */
const userAgent = "Prumod-collector (+https://github.com/prumod/prumod)";
const maxRedirects = 3;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

/** The longest wait a Retry-After header can ask for before a PDF's next attempt. */
const maxRetryAfterMs = 30_000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A response the source refuses whatever the attempt: another origin, or too many bytes. */
class RefusedResponse extends Error {}

/**
 * The wait a 429 or a 503 asks for in Retry-After, in seconds or as an HTTP date, between 0 and 30
 * seconds; null when the response asks for none or the value does not read. Every HTTP date is in
 * GMT, but the obsolete asctime form does not say so, and `Date.parse` would read it as local time.
 */
function retryAfterMs(response: Response, now: Date): number | null {
  if (response.status !== 429 && response.status !== 503) return null;

  const value = response.headers.get("retry-after")?.trim() ?? "";

  if (value === "") return null;

  const date = value.endsWith("GMT") ? value : `${value} GMT`;
  const ms = /^\d+$/.test(value) ? Number(value) * 1_000 : Date.parse(date) - now.getTime();

  return Number.isNaN(ms) ? null : Math.min(Math.max(ms, 0), maxRetryAfterMs);
}

/** A PDF's bytes, or why there are none: «transient» may pass by the next run, «permanent» not. */
type Download = { readonly bytes: Uint8Array } | { readonly failure: "transient" | "permanent" };

/**
 * GETs `url`, following at most three redirects and only within `origin`: the feed's links are
 * checked to be the Diário da República's, and a redirect must not lead anywhere else.
 */
async function getWithin(
  origin: string,
  url: string,
  init: { headers?: Record<string, string>; signal: AbortSignal },
): Promise<Response> {
  let current = url;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetch(current, {
      headers: { ...init.headers, "User-Agent": userAgent },
      redirect: "manual",
      signal: init.signal,
    });

    if (!redirectStatuses.has(response.status)) return response;

    await response.body?.cancel();

    const location = response.headers.get("location");
    const next = location === null ? undefined : new URL(location, current);

    if (next?.origin !== origin) throw new RefusedResponse("A redirect leaves the origin.");

    current = next.href;
  }

  throw new RefusedResponse("Too many redirects.");
}

/** The response's body, refused once it passes `maxBytes`, declared or not. */
async function bodyOf(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
    await response.body?.cancel();
    throw new RefusedResponse("The response is too large.");
  }

  const chunks: Uint8Array[] = [];
  let size = 0;

  if (response.body !== null)
    for await (const chunk of response.body) {
      size += chunk.byteLength;

      if (size > maxBytes) throw new RefusedResponse("The response is too large.");

      chunks.push(chunk);
    }

  const body = new Uint8Array(size);
  let offset = 0;

  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return body;
}

/**
 * The Diário da República's Parte L: today's items from the RSS feed, asked with a conditional GET
 * so an unchanged feed costs one 304, and each anúncio from its PDF, of which only the text is
 * read and nothing is kept. The feed cursor moves only when a run confirms its listing.
 */
export class DiarioDaRepublicaSource implements AnuncioSource {
  private readonly origin: string;
  private pdfRequested = false;

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly config: DiarioDaRepublicaConfig,
    private readonly sleep: (ms: number) => Promise<void> = wait,
  ) {
    this.origin = new URL(config.feedUrl).origin;
  }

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
      // The request's timeout signal also ends a body that is still arriving.
      const body = await bodyOf(response, this.config.maxFeedBytes);

      feed = parseFeed(new TextDecoder().decode(body), this.origin);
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
    const download = await this.downloadPdf(item.link);

    if ("failure" in download)
      return download.failure === "transient"
        ? { kind: "unavailable" }
        : { kind: "unreadable", reason: "downloadFailed" };

    const { bytes } = download;

    let text: string;

    try {
      // Errors only: pdf.js warnings go to the console, and the job's log is public.
      const pdf = await getDocumentProxy(bytes, { verbosity: 0 });

      text = (await extractText(pdf, { mergePages: true })).text;
    } catch {
      return { kind: "unreadable", reason: "unreadablePdf" };
    }

    try {
      const parsed = parseAnuncioText(text, item);

      return parsed.isOk
        ? parsed.value
        : { kind: "unreadable", reason: unreadableReason[parsed.error._tag] };
    } catch {
      return { kind: "unreadable", reason: "unparseableText" };
    }
  }

  /**
   * The PDF's bytes. A 429, a 5xx, a dropped connection or a timeout is tried again, after the wait
   * a 429 or 503 asks for in Retry-After, or else after a wait that doubles; when every attempt
   * fails so, the failure is transient. Another answer, a redirect off the origin or too many bytes
   * is permanent at once.
   */
  private async downloadPdf(link: string): Promise<Download> {
    const { pdfAttempts, pdfRetryDelayMs, pdfPauseMs, pdfTimeoutMs, maxPdfBytes } = this.config;
    let askedWait: number | null = null;

    for (let attempt = 1; attempt <= pdfAttempts; attempt += 1) {
      if (attempt > 1) await this.sleep(askedWait ?? pdfRetryDelayMs * 2 ** (attempt - 2));
      else if (this.pdfRequested) await this.sleep(pdfPauseMs);

      this.pdfRequested = true;
      askedWait = null;

      try {
        const response = await getWithin(this.origin, link, {
          signal: AbortSignal.timeout(pdfTimeoutMs),
        });

        if (response.ok) return { bytes: await bodyOf(response, maxPdfBytes) };

        await response.body?.cancel();

        if (response.status !== 429 && response.status < 500) return { failure: "permanent" };

        askedWait = retryAfterMs(response, this.clock.now());
      } catch (error) {
        if (error instanceof RefusedResponse) return { failure: "permanent" };
      }
    }

    return { failure: "transient" };
  }

  private async fetchFeed(headers: Record<string, string>): Promise<Response> {
    const { feedUrl, feedAttempts, retryDelayMs, requestTimeoutMs } = this.config;
    let failure = "no attempt";

    for (let attempt = 1; attempt <= feedAttempts; attempt += 1) {
      if (attempt > 1) await this.sleep(retryDelayMs);

      try {
        const response = await getWithin(this.origin, feedUrl, {
          headers,
          signal: AbortSignal.timeout(requestTimeoutMs),
        });

        if (response.status === 200 || response.status === 304) return response;

        await response.body?.cancel();
        failure = `HTTP ${response.status}`;
      } catch (error) {
        failure = error instanceof RefusedResponse ? "refused response" : "no response";
      }
    }

    throw new FeedUnavailable(failure);
  }
}
