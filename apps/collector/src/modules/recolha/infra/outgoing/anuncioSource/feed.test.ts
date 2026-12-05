import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFeed } from "./feed";

// Typical tests: the Diário da República's Parte L feed of 2026-12-02, cut to three items
// (apps/collector/tests/fixtures/diarioDaRepublica/feed-2026-12-02.xml).

const feed = readFileSync(
  new URL(
    "../../../../../../tests/fixtures/diarioDaRepublica/feed-2026-12-02.xml",
    import.meta.url,
  ),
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

  it("reads a channel description wrapped in CDATA", () => {
    const wrapped = feed.replace(
      /<description>(Di[^<]*)<\/description>/,
      "<description><![CDATA[$1]]></description>",
    );

    expect(wrapped).not.toBe(feed);
    expect(parseFeed(wrapped, origin).publicationDate).toBe("2026-12-02");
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

  it("refuses a feed that names a day the calendar does not have", () => {
    const impossible = feed.replace("Parte L - 2026-12-02", "Parte L - 2026-02-30");

    expect(impossible).not.toBe(feed);
    expect(() => parseFeed(impossible, origin)).toThrow(/day/);
  });

  it.each([
    ["a query", "419978880.pdf?x=1"],
    ["a fragment", "419978880.pdf#page=2"],
    ["credentials", "419978880.pdf"],
  ])("refuses an item whose link carries %s", (what, file) => {
    const link = "https://files.diariodarepublica.pt/cp_hora/2026/12/233/" + file;

    const odd = feed.replace(
      "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419978880.pdf",
      what === "credentials" ? link.replace("https://", "https://user:pass@") : link,
    );

    expect(() => parseFeed(odd, origin)).toThrow(/link/);
  });

  it("stores the link as the URL reads it", () => {
    const spaced = feed.replace(
      "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419978880.pdf",
      "HTTPS://files.diariodarepublica.pt:443/cp_hora/2026/12/233/419978880.pdf",
    );

    expect(parseFeed(spaced, origin).items[0]?.link).toBe(
      "https://files.diariodarepublica.pt/cp_hora/2026/12/233/419978880.pdf",
    );
  });

  it("reads an item whose tag has attributes", () => {
    const tagged = feed.replaceAll("<item>", '<item xml:lang="pt">');

    expect(tagged).not.toBe(feed);
    expect(parseFeed(tagged, origin).items).toHaveLength(3);
  });
});
