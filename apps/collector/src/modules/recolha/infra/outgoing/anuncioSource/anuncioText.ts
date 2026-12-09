import { err, Exception, ok, Result } from "@prumod/shared/model";
import type {
  AlteredAnuncio,
  ParsedAnuncio,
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
const alteracaoSection = 29;

/** The largest values the database's columns hold: smallint, integer, a safe bigint. */
const maxLoteNumero = 32_767;
const maxPrazoDias = 2_147_483_647;

export class InvalidPrice extends Exception("InvalidPrice")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: invalid price." });
  }
}

export class InvalidPrazo extends Exception("InvalidPrazo")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: invalid prazo." });
  }
}

export class InvalidDate extends Exception("InvalidDate")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: invalid date." });
  }
}

export class NoLotes extends Exception("NoLotes")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: no lotes found." });
  }
}

export class InvalidLoteNumero extends Exception("InvalidLoteNumero")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: invalid lote numero." });
  }
}

export class SelfAlteration extends Exception("SelfAlteration")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: it alters itself." });
  }
}

export class NulCharacter extends Exception("NulCharacter")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: NUL character in text." });
  }
}

export class NoContractType extends Exception("NoContractType")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: missing contract type." });
  }
}

export class MissingIdentity extends Exception("MissingIdentity")<{ message: string }> {
  constructor() {
    super({ message: "Unreadable anúncio: missing identity." });
  }
}

/** A value the anúncio prints in a shape the parser does not accept: the anúncio stays unread. */
export type Unreadable =
  | InvalidPrice
  | InvalidPrazo
  | InvalidDate
  | NoLotes
  | InvalidLoteNumero
  | SelfAlteration
  | NulCharacter
  | NoContractType
  | MissingIdentity;

/** Explicit map from exception `_tag` to stored `recolha_item.last_error` reason string. */
export const unreadableReason: Record<Unreadable["_tag"], string> = {
  InvalidPrice: "invalidPrice",
  InvalidPrazo: "invalidPrazo",
  InvalidDate: "invalidDate",
  NoLotes: "noLotes",
  InvalidLoteNumero: "invalidLoteNumero",
  SelfAlteration: "selfAlteration",
  NulCharacter: "nulCharacter",
  NoContractType: "noContractType",
  MissingIdentity: "missingIdentity",
};

/** A readable anúncio text: an empreitada or another contract type. */
export type ParsedAnuncioText =
  | { readonly kind: "empreitada"; readonly anuncio: ParsedAnuncio }
  | { readonly kind: "outroContrato" };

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
function centsOf(amount: string | null): Result<number | null, InvalidPrice> {
  if (amount === null) return ok(null);

  const match = /^(\d{1,3}(?:\.\d{3})*|\d+),(\d{2}) EUR$/.exec(amount);
  const cents = match ? Number(match[1]!.replaceAll(".", "")) * 100 + Number(match[2]) : NaN;

  if (!Number.isSafeInteger(cents)) return err(new InvalidPrice());

  return ok(cents);
}

function cpvOf(vocabulario: string | null): string | null {
  return vocabulario === null ? null : (/^(\d{8})/.exec(vocabulario)?.[1] ?? null);
}

/** A prazo in days; null when it is missing or stated in another unit, such as «12 MESES». */
function daysOf(prazo: string | null): Result<number | null, InvalidPrazo> {
  const match = prazo === null ? null : /^(\d+) DIAS?$/i.exec(prazo);

  if (!match) return ok(null);

  const days = Number(match[1]);

  if (days > maxPrazoDias) return err(new InvalidPrazo());

  return ok(days);
}

/** «14-12-2026 17:00», Lisbon time; null when the anúncio states it in another shape or not at all. */
function deadlineOf(prazo: string | null): Result<Date | null, InvalidDate> {
  const match = prazo === null ? null : /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(prazo);

  if (!match) return ok(null);

  const [, day, month, year, hour, minute] = match.map(Number);
  const instant = lisbonWallTime(year!, month!, day!, hour!, minute!);

  return instant.isOk ? ok(instant.value) : err(new InvalidDate());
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

function alteredAnuncio(lines: readonly string[]): Result<AlteredAnuncio | null, InvalidDate> {
  const header = lines
    .map((line) =>
      /^Alteração do Anúncio de procedimento n\.º (\S+), de (\d{4}-\d{2}-\d{2}), com o ID (\d+)/.exec(
        line,
      ),
    )
    .find((match) => match !== null);

  if (!header) return ok(null);

  const [year, month, day] = header[2]!.split("-").map(Number);

  if (!isCalendarDate(year!, month!, day!)) return err(new InvalidDate());

  return ok({ numero: header[1]!, publicationDate: header[2]!, identificacao: header[3]! });
}

/** The lotes of section 6, with their places (section 9) and prazos (section 10). */
function lotesOf(
  sections: Map<number, string[]>,
  titulo: string,
): Result<ParsedLote[], InvalidPrice | InvalidPrazo | NoLotes | InvalidLoteNumero> {
  const processo = sections.get(5) ?? [];
  const objeto = sections.get(6) ?? [];
  const locaisBlocks = byLote(sections.get(9) ?? []);
  const prazoBlocks = byLote(sections.get(10) ?? []);
  const procedureLocais = locaisOf(locaisBlocks[0]!.lines);
  const procedurePrazo = daysOf(valueOf(prazoBlocks[0]!.lines, "Prazo de execução do contrato"));

  if (!procedurePrazo.isOk) return err(procedurePrazo.error);

  const locaisFor = (numero: number) => {
    const own = locaisBlocks.find((block) => block.lotes?.includes(numero));

    return own ? locaisOf(own.lines) : procedureLocais;
  };

  const prazoFor = (numero: number): Result<number | null, InvalidPrazo> => {
    const own = prazoBlocks.find((block) => block.lotes?.includes(numero));

    return own
      ? daysOf(valueOf(own.lines, "Prazo de execução do contrato"))
      : ok(procedurePrazo.value);
  };

  // The question has no colon: «Procedimento com lotes? Sim».
  const withLotes = processo.some((line) => line.startsWith("Procedimento com lotes? Sim"));
  const lotesStart = objeto.findIndex((line) => line === "Lotes:");

  if (!withLotes || lotesStart < 0) {
    const procedure = lotesStart < 0 ? objeto : objeto.slice(0, lotesStart);

    const parsed = Result.combine({
      valorCents: centsOf(valueOf(procedure, "Preço base s/IVA")),
      prazoExecucaoDias: prazoFor(1),
    });

    if (!parsed.isOk) return err(parsed.error);

    return ok([
      {
        numero: 1,
        obra: wrappedValueOf(procedure, "Descrição") ?? titulo,
        valorCents: parsed.value.valorCents,
        cpv: cpvOf(valueOf(procedure, "Vocabulário Principal")),
        locais: locaisFor(1),
        prazoExecucaoDias: parsed.value.prazoExecucaoDias,
      },
    ]);
  }

  const loteBlocks: { numero: number; lines: string[] }[] = [];

  for (const line of objeto.slice(lotesStart + 1)) {
    const start = /^Nº: LOT-(\d+)/.exec(line);

    if (start) {
      loteBlocks.push({ numero: Number(start[1]), lines: [] });
    } else {
      loteBlocks.at(-1)?.lines.push(line);
    }
  }

  const lotes: ParsedLote[] = [];

  for (const { numero, lines: block } of loteBlocks) {
    const parsed = Result.combine({
      valorCents: centsOf(valueOf(block, "Preço base s/IVA")),
      prazoExecucaoDias: prazoFor(numero),
    });

    if (!parsed.isOk) return err(parsed.error);

    lotes.push({
      numero,
      obra: wrappedValueOf(block, "Descrição do Lote") ?? titulo,
      valorCents: parsed.value.valorCents,
      cpv: cpvOf(valueOf(block, "Vocabulário Principal")),
      locais: locaisFor(numero),
      prazoExecucaoDias: parsed.value.prazoExecucaoDias,
    });
  }

  const numeros = lotes.map((each) => each.numero);

  if (lotes.length === 0) return err(new NoLotes());

  if (
    new Set(numeros).size !== numeros.length ||
    numeros.some((each) => each < 1 || each > maxLoteNumero)
  )
    return err(new InvalidLoteNumero());

  return ok(lotes);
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
export function parseAnuncioText(
  text: string,
  item: FeedItem,
): Result<ParsedAnuncioText, Unreadable> {
  const lines = withoutPageFurniture(
    text.split(/\r?\n/).map((line) => line.trimEnd()),
    item.identificacao,
  );

  const sections = sectionsOf(lines);
  const objeto = sections.get(6) ?? [];
  const contract = valueOf(objeto, "Tipo de Contrato Principal");

  if (contract === null) return err(new NoContractType());

  if (contract !== empreitadaContract) return ok({ kind: "outroContrato" });

  if (text.includes("\u0000")) return err(new NulCharacter());

  const numero = lines
    .map((line) => /^Anúncio de procedimento n\.º (\S+)$/.exec(line)?.[1])
    .find((found) => found !== undefined);

  const titulo = wrappedValueOf(objeto, "Designação do contrato");
  const entidade = sections.get(1) ?? [];
  const designacao = wrappedValueOf(entidade, "Designação da entidade adjudicante");

  if (numero === undefined || titulo === null || designacao === null)
    return err(new MissingIdentity());

  const condicoes = sections.get(13) ?? [];

  const parsed = Result.combine({
    alters: alteredAnuncio(lines.slice(0, 6)),
    deadline: deadlineOf(valueOf(condicoes, "Prazo para apresentação das propostas")),
    lotes: lotesOf(sections, titulo),
  });

  if (!parsed.isOk) return err(parsed.error);

  if (parsed.value.alters?.identificacao === item.identificacao) return err(new SelfAlteration());

  return ok({
    kind: "empreitada",
    anuncio: {
      identificacao: item.identificacao,
      numero,
      publicationDate: item.publicationDate,
      link: item.link,
      alters: parsed.value.alters,
      motivo: wrappedValueOf(sections.get(alteracaoSection) ?? [], "Motivo da Alteração"),
      descricaoAlteracoes: wrappedValueOf(
        sections.get(alteracaoSection) ?? [],
        "Descrição das Alterações",
      ),
      entidade: { designacao, nipcRaw: valueOf(entidade, "NIPC") },
      titulo,
      plataforma: valueOf(condicoes, "Plataforma eletrónica utilizada pela entidade adjudicante"),
      deadline: parsed.value.deadline,
      texto: textoWithoutAuthors(lines),
      lotes: parsed.value.lotes,
    },
  });
}
