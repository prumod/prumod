import type { FeedItem } from "./anuncio.source";
import { isCalendarDate } from "../../../domain/clock";

const pdfPath = /^\/cp_hora\/\d{4}\/\d{2}\/\d+\/(\d+)\.pdf$/;
const itemTag = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g;

function cdata(text: string) {
  return text
    .replace(/^\s*<!\[CDATA\[\s*/, "")
    .replace(/\s*\]\]>\s*$/, "")
    .trim();
}

export type ParsedFeed = { publicationDate: string; items: FeedItem[] };

function identificacaoOf(url: URL | undefined, origin: string) {
  if (url === undefined || url.origin !== origin) return undefined;

  if (url.search !== "" || url.hash !== "" || url.username !== "" || url.password !== "")
    return undefined;

  return pdfPath.exec(url.pathname)?.[1];
}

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
