import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { createDb } from "@prumod/db";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../../tests/support/disposableDatabase";
import type { DisposableDatabase } from "../../../../../../tests/support/disposableDatabase";
import { textPdf } from "../../../../../../tests/support/textPdf";
import { FeedUnavailable } from "./anuncio.source";
import type { FeedItem } from "./anuncio.source";
import { FixedClock } from "../../../domain/clock";
import { DiarioDaRepublicaSource } from "./DiarioDaRepublicaSource";
import type { DiarioDaRepublicaConfig } from "./DiarioDaRepublicaSource";

// Typical tests: how the source talks to the Diário da República's server, against two local
// servers: the Diário da República's origin and another origin it must never reach.

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

class LocalServer {
  readonly requests: IncomingMessage[] = [];
  handler: Handler = (_, response) => response.writeHead(404).end();

  private constructor(private readonly server: Server) {}

  static async start() {
    let local: LocalServer | undefined;

    const server = createServer((request, response) => {
      local!.requests.push(request);
      local!.handler(request, response);
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    local = new LocalServer(server);

    return local;
  }

  get origin() {
    // SAFETY: listen() on a TCP port, never a pipe, so address() is an AddressInfo.
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async close() {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

const anuncio = textPdf(
  readFileSync(
    new URL("../../../../../../tests/fixtures/diarioDaRepublica/419978880.txt", import.meta.url),
    "utf8",
  ),
);

const pdfPath = "/cp_hora/2026/12/233/419978880.pdf";
const feedPath = "/rss/serie2&parte=l.xml";

let database: DisposableDatabase;
let diario: LocalServer;
let elsewhere: LocalServer;

beforeAll(async () => {
  database = await createDisposableDatabase();
  diario = await LocalServer.start();
  elsewhere = await LocalServer.start();
});

afterEach(() => {
  diario.requests.length = 0;
  elsewhere.requests.length = 0;
});

afterAll(async () => {
  await diario?.close();
  await elsewhere?.close();
  await database?.close();
});

function source(
  overrides: Partial<DiarioDaRepublicaConfig> = {},
  sleep?: (ms: number) => Promise<void>,
) {
  return new DiarioDaRepublicaSource(
    createDb({ DATABASE_URL: database.urlAs("cairn_collector") }),
    new FixedClock(new Date("2026-12-02T10:25:00Z")),
    {
      feedUrl: diario.origin + feedPath,
      feedAttempts: 1,
      retryDelayMs: 0,
      requestTimeoutMs: 2_000,
      pdfAttempts: 3,
      pdfRetryDelayMs: 0,
      pdfPauseMs: 0,
      pdfTimeoutMs: 2_000,
      maxFeedBytes: 100_000,
      maxPdfBytes: 1_000_000,
      ...overrides,
    },
    sleep,
  );
}

function item(): FeedItem {
  return {
    identificacao: "419978880",
    link: diario.origin + pdfPath,
    publicationDate: "2026-12-02",
  };
}

const feed = (origin: string) => `<rss><channel>
<description>Diário do Dia - Série II  - Parte L - 2026-12-02</description>
<item><link><![CDATA[${origin}${pdfPath}]]></link></item>
</channel></rss>`;

function servePdf(response: ServerResponse) {
  response.writeHead(200, { "content-type": "application/pdf" }).end(anuncio);
}

describe("DiarioDaRepublicaSource", () => {
  it("names the project in its User-Agent, and nothing else", async () => {
    diario.handler = (request, response) =>
      request.url === feedPath
        ? response.writeHead(200).end(feed(diario.origin))
        : servePdf(response);

    await source().listToday();
    await source().read(item());

    expect(diario.requests.map((request) => request.headers["user-agent"])).toEqual([
      "Prumod-collector (+https://github.com/prumod/prumod)",
      "Prumod-collector (+https://github.com/prumod/prumod)",
    ]);
  });

  describe("redirects", () => {
    it("follows a redirect within the Diário da República", async () => {
      diario.handler = (request, response) =>
        request.url === pdfPath
          ? response.writeHead(302, { location: "/moved.pdf" }).end()
          : servePdf(response);

      expect((await source().read(item())).kind).toBe("empreitada");
    });

    it("never follows a PDF's redirect to another origin", async () => {
      diario.handler = (_, response) =>
        response.writeHead(302, { location: elsewhere.origin + pdfPath }).end();
      elsewhere.handler = (_, response) => servePdf(response);

      expect(await source().read(item())).toEqual({ kind: "unreadable", reason: "downloadFailed" });
      expect(elsewhere.requests).toHaveLength(0);
    });

    it("never follows the feed's redirect to another origin", async () => {
      diario.handler = (_, response) =>
        response.writeHead(301, { location: elsewhere.origin + feedPath }).end();
      elsewhere.handler = (_, response) => response.writeHead(200).end(feed(elsewhere.origin));

      await expect(source().listToday()).rejects.toBeInstanceOf(FeedUnavailable);
      expect(elsewhere.requests).toHaveLength(0);
    });
  });

  describe("size limits", () => {
    it.each([
      ["declares", { "content-length": "5000" }],
      ["streams without declaring", {}],
    ])("refuses a PDF that %s more bytes than its limit", async (_, headers) => {
      diario.handler = (_, response) => {
        response.writeHead(200, headers);
        response.write(Buffer.alloc(2_500));
        response.end(Buffer.alloc(2_500));
      };

      expect(await source({ maxPdfBytes: 1_000 }).read(item())).toEqual({
        kind: "unreadable",
        reason: "downloadFailed",
      });
    });

    it("refuses a feed larger than its limit", async () => {
      diario.handler = (_, response) => response.writeHead(200).end(feed(diario.origin));

      await expect(source({ maxFeedBytes: 50 }).listToday()).rejects.toBeInstanceOf(
        FeedUnavailable,
      );
    });
  });

  it("waits between feed attempts through its injected sleep", async () => {
    const waits: number[] = [];

    diario.handler = (_, response) => response.writeHead(503).end();

    await expect(
      source({ feedAttempts: 3, retryDelayMs: 300_000 }, async (ms) => {
        waits.push(ms);
      }).listToday(),
    ).rejects.toBeInstanceOf(FeedUnavailable);
    expect(waits).toEqual([300_000, 300_000]);
  });

  it("pauses between one PDF request and the next", async () => {
    const arrivals: number[] = [];

    diario.handler = (_, response) => {
      arrivals.push(performance.now());
      servePdf(response);
    };

    const pausing = source({ pdfPauseMs: 300 });

    await pausing.read(item());
    await pausing.read(item());

    expect(arrivals).toHaveLength(2);
    expect(arrivals[1]! - arrivals[0]!).toBeGreaterThanOrEqual(290);
  });

  describe("PDF retries", () => {
    it.each([
      [[503, 429, 200], "empreitada", 3],
      [[503, 503, 503], "unavailable", 3],
      [[429, 502, 504], "unavailable", 3],
      [[404], "unreadable", 1],
      [[403], "unreadable", 1],
    ] as const)("answers %j: %s after %i requests", async (statuses, kind, requests) => {
      const queue: number[] = [...statuses];

      diario.handler = (_, response) => {
        const status = queue.shift() ?? 200;

        if (status === 200) servePdf(response);
        else response.writeHead(status).end();
      };

      expect((await source().read(item())).kind).toBe(kind);
      expect(diario.requests).toHaveLength(requests);
    });

    it("tries again after a dropped connection", async () => {
      let first = true;

      diario.handler = (request, response) => {
        if (first) {
          first = false;
          request.socket.destroy();
        } else {
          servePdf(response);
        }
      };

      expect((await source().read(item())).kind).toBe("empreitada");
    });

    it("leaves a PDF that never answers, after its attempts, for the next run", async () => {
      diario.handler = () => {};

      expect(await source({ pdfTimeoutMs: 100, pdfAttempts: 2 }).read(item())).toEqual({
        kind: "unavailable",
      });
      expect(diario.requests).toHaveLength(2);
    });

    it("leaves a PDF whose connection drops on every attempt for the next run", async () => {
      diario.handler = (request) => request.socket.destroy();

      expect(await source().read(item())).toEqual({ kind: "unavailable" });
      expect(diario.requests).toHaveLength(3);
    });
  });

  describe("waits between PDF attempts", () => {
    async function waitsFor(headers: Record<string, string>, status = 503) {
      const waits: number[] = [];
      let first = true;

      diario.handler = (_, response) => {
        if (first) {
          first = false;
          response.writeHead(status, headers).end();
        } else {
          servePdf(response);
        }
      };

      const read = await source({ pdfRetryDelayMs: 1_000 }, async (ms) => {
        waits.push(ms);
      }).read(item());

      expect(read.kind).toBe("empreitada");

      return waits;
    }

    it("doubles its own wait without a Retry-After", async () => {
      const waits: number[] = [];

      diario.handler = (_, response) => response.writeHead(503).end();
      await source({ pdfRetryDelayMs: 1_000 }, async (ms) => {
        waits.push(ms);
      }).read(item());

      expect(waits).toEqual([1_000, 2_000]);
    });

    it.each([
      ["seconds on a 429", { "retry-after": "7" }, 429, 7_000],
      ["seconds on a 503", { "retry-after": "3" }, 503, 3_000],
      ["an HTTP date", { "retry-after": "Wed, 02 Dec 2026 10:25:12 GMT" }, 503, 12_000],
      [
        "an asctime HTTP date, which names no zone",
        { "retry-after": "Wed Dec  2 10:25:12 2026" },
        503,
        12_000,
      ],
      ["a past HTTP date", { "retry-after": "Wed, 02 Dec 2026 10:24:00 GMT" }, 503, 0],
      ["more than 30 seconds", { "retry-after": "3600" }, 429, 30_000],
      ["a date beyond 30 seconds", { "retry-after": "Thu, 03 Dec 2026 10:25:00 GMT" }, 503, 30_000],
      ["an unreadable value", { "retry-after": "soon" }, 503, 1_000],
    ])("honours a Retry-After of %s, at most 30 seconds", async (_, headers, status, wait) => {
      expect(await waitsFor(headers, status)).toEqual([wait]);
    });
  });
});
