import type { FeedItem } from "../domain/anuncio.source";

// The Parte L RSS feed of the Diário da República (design #154): items carry a title, a
// description and the PDF link, with no date or guid. The channel's description names the day:
// «Diário do Dia - Série II  - Parte L - 2026-12-02». The IdIncm is the PDF's file name.

const pdfPath = /^\/cp_hora\/\d{4}\/\d{2}\/\d+\/(\d+)\.pdf$/;

function cdata(text: string) {
  return text
    .replace(/^\s*<!\[CDATA\[\s*/, "")
    .replace(/\s*\]\]>\s*$/, "")
    .trim();
}

export type ParsedFeed = { publicationDate: string; items: FeedItem[] };

/** Reads the feed. Every item must link to a PDF on `origin`, the feed's own origin. */
export function parseFeed(xml: string, origin: string): ParsedFeed {
  const channel = xml.split("<item>")[0] ?? "";
  const description = /<description>([^<]*)<\/description>/.exec(channel)?.[1] ?? "";
  const publicationDate = /(\d{4}-\d{2}-\d{2})\s*$/.exec(description.trim())?.[1];

  if (publicationDate === undefined) throw new Error("The feed names no day.");

  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((match) => {
    const link = cdata(/<link>([\s\S]*?)<\/link>/.exec(match[1] ?? "")?.[1] ?? "");
    const url = URL.canParse(link) ? new URL(link) : undefined;
    const identificacao = url?.origin === origin ? pdfPath.exec(url.pathname)?.[1] : undefined;

    if (identificacao === undefined) throw new Error("A feed item has an unexpected link.");

    return { identificacao, link, publicationDate };
  });

  return { publicationDate, items };
}
