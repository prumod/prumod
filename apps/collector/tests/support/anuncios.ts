import type { ParsedAnuncio, ParsedLote, PrintedLocal } from "../../src/modules/recolha/recolha";

// Example anúncios for the scenarios. The defaults are the real public anúncio n.º 28442/2026 of
// the Município de Oliveira de Azeméis (Diário da República n.º 233/2026, 2.ª série, 2026-12-02).

/** A fixture IdIncm for an anúncio number: «28442/2026» → «419928442». */
export function idIncmOf(numero: string) {
  const [number] = numero.split("/");

  return "4199" + (number ?? "").padStart(5, "0");
}

export const oliveiraDeAzemeis: PrintedLocal = {
  distrito: "Aveiro",
  concelho: "Oliveira de Azemeis",
  freguesia:
    "União das Freguesias de Oliveira de Azeméis, Santiago de Riba-Ul, Ul, Macinhata da Seixa e Madail",
};

export function lote(overrides: Partial<ParsedLote> = {}): ParsedLote {
  return {
    numero: 1,
    obra: "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
    valorCents: 22_000_000,
    cpv: "45214210",
    locais: [oliveiraDeAzemeis],
    prazoExecucaoDias: 180,
    ...overrides,
  };
}

export function empreitada(
  numero: string,
  overrides: Partial<Omit<ParsedAnuncio, "identificacao" | "numero">> = {},
): ParsedAnuncio {
  const identificacao = idIncmOf(numero);

  return {
    identificacao,
    numero,
    publicationDate: "2026-12-02",
    link: `https://files.diariodarepublica.pt/cp_hora/fixture/${identificacao}.pdf`,
    alters: null,
    motivo: null,
    descricaoAlteracoes: null,
    entidade: { designacao: "Município de Oliveira de Azeméis", nipcRaw: "506302970" },
    titulo: "Empreitada: Reabilitação e Ampliação da Escola Básica de Madail",
    plataforma: "ACIN",
    deadline: new Date("2026-12-14T17:00:00Z"),
    texto: "Anúncio de procedimento n.º " + numero,
    lotes: [lote()],
    ...overrides,
  };
}

/** «02/12/2026» → «2026-12-02». */
export function isoDate(portuguese: string) {
  const [day, month, year] = portuguese.split("/");

  return `${year}-${month}-${day}`;
}

/** «220.000,00 EUR» or «220 000,00 €» → 22000000 cents. */
export function cents(amount: string) {
  const match = /^(\d+)(?:,(\d{1,2}))?$/.exec(amount.replace(/[^\d,]/g, ""));

  if (!match) throw new Error(`«${amount}» is not an amount in euros.`);

  return Number(match[1]! + (match[2] ?? "").padEnd(2, "0"));
}

/** Two-column tables list a field and its value; the first row arrives as the header. */
export function fields(rows: readonly Readonly<Record<string, string>>[]) {
  const [first] = rows;

  if (first === undefined) throw new Error("Expected a two-column table.");

  const [field, value] = Object.keys(first);

  if (field === undefined || value === undefined) throw new Error("Expected a two-column table.");

  const map = new Map<string, string>([[field, value]]);

  for (const row of rows) map.set(row[field] ?? "", row[value] ?? "");

  return {
    get(name: string) {
      const found = map.get(name);

      if (found === undefined) throw new Error(`The table has no «${name}».`);

      return found;
    },
  };
}
