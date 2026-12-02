import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFeed } from "./feed";

// Typical tests: the Diário da República's Parte L feed of 2026-12-02, cut to three items
// (apps/collector/tests/fixtures/diarioDaRepublica/feed-2026-12-02.xml).

const feed = readFileSync(
  new URL("../../../../tests/fixtures/diarioDaRepublica/feed-2026-12-02.xml", import.meta.url),
  "utf8",
);

const origin = "https://files.diariodarepublica.pt";

describe("parseFeed", () => {
  it("reads the feed's day and each item's IdIncm and link", () => {
    expect(parseFeed(feed, origin)).toEqual({
      publicationDate: "2026-12-02",
      items: [
        {
          identificacao: "419978880",
          link: "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419978880.pdf",
          publicationDate: "2026-12-02",
        },
        {
          identificacao: "419978924",
          link: "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419978924.pdf",
          publicationDate: "2026-12-02",
        },
        {
          identificacao: "419978854",
          link: "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419978854.pdf",
          publicationDate: "2026-12-02",
        },
      ],
    });
  });

  it("reads a day without items", () => {
    const empty = feed.replace(/<item>[\s\S]*<\/item>/, "");

    expect(parseFeed(empty, origin)).toEqual({ publicationDate: "2026-12-02", items: [] });
  });

  it("refuses a feed that names no day", () => {
    expect(() => parseFeed("<rss><channel></channel></rss>", origin)).toThrow(/day/);
  });

  it("refuses an item whose link is not a Diário da República PDF", () => {
    const foreign = feed.replace(
      "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419978880.pdf",
      "https://example.test/419978880.pdf",
    );

    expect(() => parseFeed(foreign, origin)).toThrow(/link/);
  });
});
