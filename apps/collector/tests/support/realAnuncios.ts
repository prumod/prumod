import { readFileSync } from "node:fs";
import { parseAnuncioText } from "../../src/modules/recolha/recolha";
import type { ParsedAnuncio } from "../../src/modules/recolha/recolha";

// Real public anúncios of the Diário da República (tests/fixtures/diarioDaRepublica/README.md),
// read by the collector's parser. The pairs below are an original and its alteração.

/** The anúncios the committed fixtures hold, by IdIncm, with the date the Diário published each. */
export const realAnuncios = {
  /** An empreitada with three places in section 9: its lote reads «Vários locais». */
  tresLocais: { identificacao: "419978900", numero: "28450/2026", publicationDate: "2026-12-02" },
  /** An empreitada with two lotes; its prazo ends 08-07-2026 23:59. */
  moldeDeMeãs: { identificacao: "419964514", numero: "15608/2026", publicationDate: "2026-06-17" },
  /** Its alteração: the same two lotes, the prazo moved to 13-07-2026 23:59. */
  moldeDeMeãsAlterado: {
    identificacao: "419966402",
    numero: "17369/2026",
    publicationDate: "2026-07-07",
  },
  /** An empreitada without lotes; its prazo ends 03-11-2026 18:00. */
  saneamento: { identificacao: "419974319", numero: "24618/2026", publicationDate: "2026-10-06" },
  /** Its alteração: the prazo moved to 18-11-2026 18:00. */
  saneamentoAlterado: {
    identificacao: "419976827",
    numero: "26672/2026",
    publicationDate: "2026-11-05",
  },
} as const;

export type RealAnuncio = (typeof realAnuncios)[keyof typeof realAnuncios];

export function realTextOf(anuncio: RealAnuncio) {
  return readFileSync(
    new URL(`../fixtures/diarioDaRepublica/${anuncio.identificacao}.txt`, import.meta.url),
    "utf8",
  );
}

/** A committed real anúncio, as the parser reads it. */
export function parsedReal(anuncio: RealAnuncio): ParsedAnuncio {
  const parsed = parseAnuncioText(realTextOf(anuncio), {
    identificacao: anuncio.identificacao,
    link: `https://files.diariodarepublica.pt/cp_hora/fixture/${anuncio.identificacao}.pdf`,
    publicationDate: anuncio.publicationDate,
  }).getOrThrow();

  if (parsed.kind !== "empreitada") throw new Error(anuncio.numero + " is not an empreitada");

  return parsed.anuncio;
}

/** What an alteração prints about the anúncio it alters. */
export type Altered = { readonly numero: string; readonly publicationDate: string };

/**
 * The text of a committed real anúncio under another number, so a controlled Diário da República
 * can serve it as the anúncio of that number. An alteração also names the anúncio it alters; the
 * IdIncm follows the number as the fixture source and the controlled server build it.
 */
export function realTextAs(
  anuncio: RealAnuncio,
  numero: string,
  idIncm: string,
  altered?: Altered & { readonly idIncm: string },
) {
  const text = realTextOf(anuncio)
    .replaceAll(
      `Anúncio de procedimento n.º ${anuncio.numero}`,
      `Anúncio de procedimento n.º ${numero}`,
    )
    .replaceAll(anuncio.identificacao, idIncm);

  if (altered === undefined) return text;

  return text.replace(
    /^Alteração do Anúncio de procedimento n\.º \S+, de \d{4}-\d{2}-\d{2}, com o ID \d+/m,
    `Alteração do Anúncio de procedimento n.º ${altered.numero}, de ${altered.publicationDate}, com o ID ${altered.idIncm}`,
  );
}
