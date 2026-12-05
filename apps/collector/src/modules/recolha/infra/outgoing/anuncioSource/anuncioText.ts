import type {
  AlteredAnuncio,
  AnuncioRead,
  ParsedLote,
  PrintedLocal,
} from "../../../domain/anuncio";
import type { FeedItem } from "./anuncio.source";
import { isCalendarDate, lisbonWallTime } from "../../../domain/clock";

// Reads the text that unpdf extracts from a Diário da República anúncio (2.ª série, Parte L;
// Portaria n.º 318-A/2023, Anexo I). The fixtures in apps/collector/tests/fixtures/diarioDaRepublica
// show the shapes this parser handles.

const empreitadaContract = "Empreitada de Obras Públicas";

// The section headings as the real anúncios print them (Portaria n.º 318-A/2023, Anexo I). Only
// these lines are headings: a capitalised numbered list in a section's text, such as «9 - ARRANJOS
// EXTERIORES» in section 6, is that section's text. Section 15's title wraps; this is its first
// line. A section whose title is missing here is read as the previous section's text, which the
// parser does not read past its first labelled values.
const sectionTitles = new Map<number, string>([
  [1, "IDENTIFICAÇÃO E CONTACTOS DA ENTIDADE ADJUDICANTE"],
  [2, "JORNAL OFICIAL DA UNIÃO EUROPEIA"],
  [3, "AVISO"],
  [5, "PROCESSO"],
  [6, "OBJETO DO CONTRATO"],
  [7, "INDICAÇÕES ADICIONAIS"],
  [8, "TÉCNICAS"],
  [9, "LOCAL DA EXECUÇÃO DO CONTRATO"],
  [10, "PRAZO DE EXECUÇÃO DO CONTRATO"],
  [11, "FUNDOS EU"],
  [12, "DOCUMENTOS DE HABILITAÇÃO"],
  [13, "CONDIÇÕES DE APRESENTAÇÃO"],
  [14, "PRESTAÇÃO DE CAUÇÃO"],
  [15, "FORNECIMENTO DAS PEÇAS DO CONCURSO, APRESENTAÇÃO DE PEDIDOS DE PARTICIPAÇÃO E"],
  [20, "OUTROS REQUISITOS"],
  [21, "CRITÉRIO DE ADJUDICAÇÃO"],
  [24, "CONDIÇÕES DO CONTRATO"],
  [25, "COMPRA PÚBLICA ESTRATÉGICA"],
  [26, "INFORMAÇÕES ADICIONAIS"],
  [27, "IDENTIFICAÇÃO E CONTACTOS DO ÓRGÃO DE RECURSOS ADMINISTRATIVOS"],
  [28, "IDENTIFICAÇÃO DO(S) AUTOR(ES) DE ANÚNCIO"],
  [29, "ALTERAÇÃO"],
]);

/** The section number a heading line opens; null for any other line. */
function headingNumber(line: string): number | null {
  const match = /^(\d{1,2}) - (.+)$/.exec(line);

  if (match === null) return null;

  const number = Number(match[1]);

  return sectionTitles.get(number) === match[2] ? number : null;
}

const labelled = /^[^:]{1,120}:(?: |$)/;
const authorsSection = 28;

/** The largest values the database's columns hold: smallint, integer, a safe bigint. */
const maxLoteNumero = 32_767;
const maxPrazoDias = 2_147_483_647;

/** A value the anúncio prints in a shape the parser does not accept: the anúncio stays unread. */
class Unreadable extends Error {
  constructor(readonly reason: string) {
    super("Unreadable anúncio: " + reason);
  }
}

/**
 * Drops the lines each page adds: «2.ª série», «N.º 233», the date, the entidade in capitals, the
 * page number and the repeated «Anúncio de procedimento n.º …», and the last page's footer.
 */
function withoutPageFurniture(lines: readonly string[], identificacao: string): string[] {
  const kept: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;

    if (line === "2.ª série") {
      const end = lines
        .slice(index, index + 8)
        .findIndex((next) => next.startsWith("Anúncio de procedimento n.º"));

      if (end > 0) {
        index += end;
        continue;
      }
    }

    if (line === identificacao || /Depósito legal n\.º/.test(line)) continue;

    kept.push(line);
  }

  return kept;
}

/**
 * Each line with the number of the section it belongs to (0 before the first heading). Sections
 * come in increasing order, so a heading-shaped line numbered at or below the current section is
 * that section's text: it can never reopen or replace a section already read.
 */
function numberedLines(lines: readonly string[]) {
  const numbered: { section: number; line: string; heading: boolean }[] = [];
  let section = 0;

  for (const line of lines) {
    const number = headingNumber(line) ?? 0;
    const heading = number > section;

    if (heading) section = number;

    numbered.push({ section, line, heading });
  }

  return numbered;
}

/** The lines of each numbered section, by its number, without the heading. */
function sectionsOf(lines: readonly string[]) {
  const sections = new Map<number, string[]>();

  for (const { section, line, heading } of numberedLines(lines)) {
    if (heading) sections.set(section, []);
    else if (section > 0) sections.get(section)!.push(line);
  }

  return sections;
}

function valueOf(lines: readonly string[], label: string): string | null {
  const prefix = label + ":";
  const line = lines.find((each) => each.startsWith(prefix));

  return line === undefined ? null : line.slice(prefix.length).trim();
}

/** A value that may continue on the next lines, until the next «Label:» line. */
function wrappedValueOf(lines: readonly string[], label: string): string | null {
  const prefix = label + ":";
  const start = lines.findIndex((each) => each.startsWith(prefix));

  if (start < 0) return null;

  const parts = [lines[start]!.slice(prefix.length).trim()];

  for (const next of lines.slice(start + 1)) {
    if (labelled.test(next) || headingNumber(next) !== null) break;

    parts.push(next.trim());
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** «220.000,00 EUR» in cents; null when the anúncio does not state it. */
function centsOf(amount: string | null): number | null {
  if (amount === null) return null;

  const match = /^(\d{1,3}(?:\.\d{3})*|\d+),(\d{2}) EUR$/.exec(amount);
  const cents = match ? Number(match[1]!.replaceAll(".", "")) * 100 + Number(match[2]) : NaN;

  if (!Number.isSafeInteger(cents)) throw new Unreadable("invalidPrice");

  return cents;
}

function cpvOf(vocabulario: string | null): string | null {
  return vocabulario === null ? null : (/^(\d{8})/.exec(vocabulario)?.[1] ?? null);
}

/** A prazo in days; null when it is missing or stated in another unit, such as «12 MESES». */
function daysOf(prazo: string | null): number | null {
  const match = prazo === null ? null : /^(\d+) DIAS?$/i.exec(prazo);

  if (!match) return null;

  const days = Number(match[1]);

  if (days > maxPrazoDias) throw new Unreadable("invalidPrazo");

  return days;
}

/** «14-12-2026 17:00», Lisbon time; null when the anúncio states it in another shape or not at all. */
function deadlineOf(prazo: string | null): Date | null {
  const match = prazo === null ? null : /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(prazo);

  if (!match) return null;

  const [, day, month, year, hour, minute] = match.map(Number);

  try {
    return lisbonWallTime(year!, month!, day!, hour!, minute!);
  } catch (error) {
    if (error instanceof RangeError) throw new Unreadable("invalidDate");

    throw error;
  }
}

function loteNumbers(identificador: string): number[] {
  return [...identificador.matchAll(/LOT-(\d+)/g)].map((match) => Number(match[1]));
}

/**
 * Splits lines into blocks that start at each «Identificador do Lote:» line. Lines before the
 * first such line belong to the procedure (key null).
 */
function byLote(lines: readonly string[]) {
  const blocks: { lotes: number[] | null; lines: string[] }[] = [{ lotes: null, lines: [] }];

  for (const line of lines) {
    const identificador = valueOf([line], "Identificador do Lote");

    if (identificador !== null) blocks.push({ lotes: loteNumbers(identificador), lines: [] });
    else blocks.at(-1)!.lines.push(line);
  }

  return blocks;
}

function locaisOf(lines: readonly string[]): PrintedLocal[] {
  const locais: PrintedLocal[] = [];
  let distrito: string | null = null;
  let concelho: string | null = null;

  for (const line of lines) {
    const field = /^(Distrito|Concelho|Freguesia): (.*)$/.exec(line);

    if (!field) continue;

    const [, name, value] = field;

    if (name === "Distrito") {
      distrito = value!.trim();
      concelho = null;
    } else if (name === "Concelho") {
      concelho = value!.trim();
    } else if (distrito !== null && concelho !== null) {
      locais.push({ distrito, concelho, freguesia: value!.trim() });
      distrito = null;
      concelho = null;
    }
  }

  return locais;
}

function alteredAnuncio(lines: readonly string[]): AlteredAnuncio | null {
  const header = lines
    .map((line) =>
      /^Alteração do Anúncio de procedimento n\.º (\S+), de (\d{4}-\d{2}-\d{2}), com o ID (\d+)/.exec(
        line,
      ),
    )
    .find((match) => match !== null);

  if (!header) return null;

  const [year, month, day] = header[2]!.split("-").map(Number);

  if (!isCalendarDate(year!, month!, day!)) throw new Unreadable("invalidDate");

  return { numero: header[1]!, publicationDate: header[2]!, identificacao: header[3]! };
}

/** The lotes of section 6, with their places (section 9) and prazos (section 10). */
function lotesOf(sections: Map<number, string[]>, titulo: string): ParsedLote[] {
  const processo = sections.get(5) ?? [];
  const objeto = sections.get(6) ?? [];
  const locaisBlocks = byLote(sections.get(9) ?? []);
  const prazoBlocks = byLote(sections.get(10) ?? []);
  const procedureLocais = locaisOf(locaisBlocks[0]!.lines);
  const procedurePrazo = daysOf(valueOf(prazoBlocks[0]!.lines, "Prazo de execução do contrato"));

  const locaisFor = (numero: number) => {
    const own = locaisBlocks.find((block) => block.lotes?.includes(numero));

    return own ? locaisOf(own.lines) : procedureLocais;
  };

  const prazoFor = (numero: number) => {
    const own = prazoBlocks.find((block) => block.lotes?.includes(numero));

    return own ? daysOf(valueOf(own.lines, "Prazo de execução do contrato")) : procedurePrazo;
  };

  // The question has no colon: «Procedimento com lotes? Sim».
  const withLotes = processo.some((line) => line.startsWith("Procedimento com lotes? Sim"));
  const lotesStart = objeto.findIndex((line) => line === "Lotes:");

  if (!withLotes || lotesStart < 0) {
    const procedure = lotesStart < 0 ? objeto : objeto.slice(0, lotesStart);

    return [
      {
        numero: 1,
        obra: wrappedValueOf(procedure, "Descrição") ?? titulo,
        valorCents: centsOf(valueOf(procedure, "Preço base s/IVA")),
        cpv: cpvOf(valueOf(procedure, "Vocabulário Principal")),
        locais: locaisFor(1),
        prazoExecucaoDias: prazoFor(1),
      },
    ];
  }

  const lotes: ParsedLote[] = [];
  let block: string[] | null = null;
  let numero = 0;

  const finish = () => {
    if (block === null) return;

    lotes.push({
      numero,
      obra: wrappedValueOf(block, "Descrição do Lote") ?? titulo,
      valorCents: centsOf(valueOf(block, "Preço base s/IVA")),
      cpv: cpvOf(valueOf(block, "Vocabulário Principal")),
      locais: locaisFor(numero),
      prazoExecucaoDias: prazoFor(numero),
    });
  };

  for (const line of objeto.slice(lotesStart + 1)) {
    const start = /^Nº: LOT-(\d+)/.exec(line);

    if (start) {
      finish();
      numero = Number(start[1]);
      block = [];
    } else {
      block?.push(line);
    }
  }

  finish();

  const numeros = lotes.map((each) => each.numero);

  if (lotes.length === 0) throw new Unreadable("noLotes");

  if (
    new Set(numeros).size !== numeros.length ||
    numeros.some((each) => each < 1 || each > maxLoteNumero)
  )
    throw new Unreadable("invalidLoteNumero");

  return lotes;
}

/** The text without section 28, which names the anúncio's authors (design #182). */
function textoWithoutAuthors(lines: readonly string[]): string {
  return numberedLines(lines)
    .filter(({ section }) => section !== authorsSection)
    .map(({ line }) => line)
    .join("\n")
    .trim();
}

/**
 * Reads one anúncio's extracted text. A text without «Tipo de Contrato Principal» cannot be read;
 * anything but an empreitada de obras públicas is another contract, kept only as its id. An
 * empreitada that prints a value the database could not store as printed, such as a NUL
 * character, an impossible date or a repeated lote, cannot be read either: it stays «por ler».
 */
export function parseAnuncioText(text: string, item: FeedItem): AnuncioRead {
  try {
    return parse(text, item);
  } catch (error) {
    if (error instanceof Unreadable) return { kind: "unreadable", reason: error.reason };

    throw error;
  }
}

function parse(text: string, item: FeedItem): AnuncioRead {
  const lines = withoutPageFurniture(
    text.split(/\r?\n/).map((line) => line.trimEnd()),
    item.identificacao,
  );

  const sections = sectionsOf(lines);
  const objeto = sections.get(6) ?? [];
  const contract = valueOf(objeto, "Tipo de Contrato Principal");

  if (contract === null) return { kind: "unreadable", reason: "noContractType" };

  if (contract !== empreitadaContract) return { kind: "outroContrato" };

  if (text.includes("\u0000")) throw new Unreadable("nulCharacter");

  const numero = lines
    .map((line) => /^Anúncio de procedimento n\.º (\S+)$/.exec(line)?.[1])
    .find((found) => found !== undefined);

  const titulo = wrappedValueOf(objeto, "Designação do contrato");
  const entidade = sections.get(1) ?? [];
  const designacao = wrappedValueOf(entidade, "Designação da entidade adjudicante");

  if (numero === undefined || titulo === null || designacao === null)
    return { kind: "unreadable", reason: "missingIdentity" };

  const condicoes = sections.get(13) ?? [];

  return {
    kind: "empreitada",
    anuncio: {
      identificacao: item.identificacao,
      numero,
      publicationDate: item.publicationDate,
      link: item.link,
      alters: alteredAnuncio(lines.slice(0, 6)),
      entidade: { designacao, nipcRaw: valueOf(entidade, "NIPC") },
      titulo,
      plataforma: valueOf(condicoes, "Plataforma eletrónica utilizada pela entidade adjudicante"),
      deadline: deadlineOf(valueOf(condicoes, "Prazo para apresentação das propostas")),
      texto: textoWithoutAuthors(lines),
      lotes: lotesOf(sections, titulo),
    },
  };
}
