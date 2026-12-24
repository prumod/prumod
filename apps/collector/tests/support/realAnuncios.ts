import { readFileSync } from "node:fs";
import { parseAnuncioText } from "../../src/modules/recolha/recolha";
import type { ParsedAnuncio } from "../../src/modules/recolha/recolha";

export const realAnuncios = {
  tresLocais: { identificacao: "419978900", numero: "28450/2026", publicationDate: "2026-12-02" },
  moldeDeMeãs: { identificacao: "419964514", numero: "15608/2026", publicationDate: "2026-06-17" },
  moldeDeMeãsAlterado: {
    identificacao: "419966402",
    numero: "17369/2026",
    publicationDate: "2026-07-07",
  },
  saneamento: { identificacao: "419974319", numero: "24618/2026", publicationDate: "2026-10-06" },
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

export function parsedReal(anuncio: RealAnuncio): ParsedAnuncio {
  const parsed = parseAnuncioText(realTextOf(anuncio), {
    identificacao: anuncio.identificacao,
    link: `https://files.diariodarepublica.pt/cp_hora/fixture/${anuncio.identificacao}.pdf`,
    publicationDate: anuncio.publicationDate,
  }).getOrThrow();

  if (parsed.kind !== "empreitada") throw new Error(anuncio.numero + " is not an empreitada");

  return parsed.anuncio;
}

export type Altered = { readonly numero: string; readonly publicationDate: string };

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
