import type { FeedItem } from "../domain/anuncio.source";
import { isCalendarDate } from "../domain/clock";

// The Parte L RSS feed of the Diário da República (design #154): items carry a title, a
// description and the PDF link, with no date or guid. The channel's description names the day:
// «Diário do Dia - Série II  - Parte L - 2026-12-02». The IdIncm is the PDF's file name.

const pdfPath = /^\/cp_hora\/\d{4}\/\d{2}\/\d+\/(\d+)\.pdf$/;
const itemTag = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g;

function cdata(text: string) {
  return text
    .replace(/^\s*<!\[CDATA\[\s*/, "")
    .replace(/\s*\]\]>\s*$/, "")
    .trim();
}

export type ParsedFeed = { publicationDate: string; items: FeedItem[] };

/** The IdIncm of a link to a PDF on `origin`, with nothing but the path; undefined otherwise. */
function identificacaoOf(url: URL | undefined, origin: string) {
  if (url === undefined || url.origin !== origin) return undefined;

  if (url.search !== "" || url.hash !== "" || url.username !== "" || url.password !== "")
    return undefined;

  return pdfPath.exec(url.pathname)?.[1];
}

/**
 * Reads the feed. Every item must link to a PDF on `origin`, the feed's own origin, and the feed
 * must name a real day.
 */
export function parseFeed(xml: string, origin: string): ParsedFeed {
  const channel = xml.split(/<item[\s>]/)[0] ?? "";
  const description = cdata(/<description>([\s\S]*?)<\/description>/.exec(channel)?.[1] ?? "");
  const publicationDate = /(\d{4})-(\d{2})-(\d{2})\s*$/.exec(description);

  if (
    publicationDate === null ||
    !isCalendarDate(
      Number(publicationDate[1]),
      Number(publicationDate[2]),
      Number(publicationDate[3]),
    )
  )
    throw new Error("The feed names no day.");

  const day = publicationDate[0].trim();

  const items = [...xml.matchAll(itemTag)].map((match) => {
    const link = cdata(/<link>([\s\S]*?)<\/link>/.exec(match[1] ?? "")?.[1] ?? "");
    const url = URL.canParse(link) ? new URL(link) : undefined;
    const identificacao = identificacaoOf(url, origin);

    if (url === undefined || identificacao === undefined)
      throw new Error("A feed item has an unexpected link.");

    return { identificacao, link: url.href, publicationDate: day };
  });

  return { publicationDate: day, items };
}
