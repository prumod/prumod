import type { AlteredAnuncio, AnuncioRead, ParsedLote, PrintedLocal } from "../domain/anuncio";
import type { FeedItem } from "../domain/anuncio.source";
import { lisbonWallTime } from "../domain/clock";

// Reads the text that unpdf extracts from a Diário da República anúncio (2.ª série, Parte L;
// Portaria n.º 318-A/2023, Anexo I). The fixtures in apps/collector/tests/fixtures/diarioDaRepublica
// show the shapes this parser handles.

const empreitadaContract = "Empreitada de Obras Públicas";
const sectionHeader = /^(\d{1,2}) - \S/;
const labelled = /^[^:]{1,120}:(?: |$)/;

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

/** The lines of each numbered section, by its number. */
function sectionsOf(lines: readonly string[]) {
  const sections = new Map<number, string[]>();
  let current: string[] = [];

  for (const line of lines) {
    const header = sectionHeader.exec(line);

    if (header) {
      current = [];
      sections.set(Number(header[1]), current);
    } else {
      current.push(line);
    }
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
    if (labelled.test(next) || sectionHeader.test(next)) break;

    parts.push(next.trim());
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function centsOf(amount: string | null): number | null {
  const match = amount === null ? null : /^([\d.]+),(\d{2}) EUR$/.exec(amount);

  if (!match) return null;

  return Number(match[1]!.replaceAll(".", "")) * 100 + Number(match[2]);
}

function cpvOf(vocabulario: string | null): string | null {
  return vocabulario === null ? null : (/^(\d{8})/.exec(vocabulario)?.[1] ?? null);
}

function daysOf(prazo: string | null): number | null {
  const match = prazo === null ? null : /^(\d+) DIAS?$/i.exec(prazo);

  return match ? Number(match[1]) : null;
}

function deadlineOf(prazo: string | null): Date | null {
  const match = prazo === null ? null : /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(prazo);

  if (!match) return null;

  const [, day, month, year, hour, minute] = match.map(Number);

  return lisbonWallTime(year!, month!, day!, hour!, minute!);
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

  return header
    ? { numero: header[1]!, publicationDate: header[2]!, identificacao: header[3]! }
    : null;
}

/** The lotes of section 6, with their places (section 9) and prazos (section 10). */
function lotesOf(sections: Map<number, string[]>, titulo: string): ParsedLote[] {
  const processo = sections.get(5) ?? [];
  const objeto = sections.get(6) ?? [];
  const locaisBlocks = byLote(sections.get(9) ?? []);
  const prazoBlocks = byLote(sections.get(10) ?? []);
  const procedureLocais = locaisOf(locaisBlocks[0]!.lines);

  const procedurePrazo = daysOf(
    valueOf(
      prazoBlocks.flatMap((block) => block.lines),
      "Prazo de execução do contrato",
    ),
  );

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

  return lotes;
}

/** The text without section 28, which names the anúncio's authors (design #182). */
function textoWithoutAuthors(lines: readonly string[]): string {
  const kept: string[] = [];
  let inAuthors = false;

  for (const line of lines) {
    const header = sectionHeader.exec(line);

    if (header) inAuthors = header[1] === "28";

    if (!inAuthors) kept.push(line);
  }

  return kept.join("\n").trim();
}

/**
 * Reads one anúncio's extracted text. A text without «Tipo de Contrato Principal» cannot be read;
 * anything but an empreitada de obras públicas is another contract, kept only as its id.
 */
export function parseAnuncioText(text: string, item: FeedItem): AnuncioRead {
  const lines = withoutPageFurniture(
    text.split(/\r?\n/).map((line) => line.trimEnd()),
    item.identificacao,
  );

  const sections = sectionsOf(lines);
  const objeto = sections.get(6) ?? [];
  const contract = valueOf(objeto, "Tipo de Contrato Principal");

  if (contract === null) return { kind: "unreadable", reason: "noContractType" };

  if (contract !== empreitadaContract) return { kind: "outroContrato" };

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
