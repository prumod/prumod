// The fixed fact rule (design «Assistant evaluation», Verifier per trial): every number, date and
// name of the world that a reply states must appear in the evidence the model had, which is the
// tool results, the turn block, the person's message and the instructions (rule 10's list). It is a
// rule, not a judgement, so it gates the evaluation; the per-sentence judge does not.
const DATE_PATTERNS: readonly RegExp[] = [
  /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g,
  /\b(\d{4})-(\d{2})-(\d{2})\b/g,
];

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** Case- and accent-insensitive form of a text, for comparing a reply with its evidence. */
export function folded(text: string) {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Mn}/gu, "")
    .toLowerCase();
}

function pad(value: string) {
  return value.padStart(2, "0");
}

/** Every date the text states, as YYYY-MM-DD: dd/mm/yyyy, yyyy-mm-dd and «30 de outubro de 2026». */
export function datesIn(text: string): readonly string[] {
  const numeric = DATE_PATTERNS.flatMap((pattern, index) =>
    [...text.matchAll(pattern)].map((match) =>
      index === 0
        ? `${match[3]}-${pad(match[2] ?? "")}-${pad(match[1] ?? "")}`
        : `${match[1]}-${match[2]}-${match[3]}`,
    ),
  );

  const written = [
    ...folded(text).matchAll(
      new RegExp(`\\b(\\d{1,2}) de (${MONTHS.map(folded).join("|")}) de (\\d{4})\\b`, "g"),
    ),
  ].map(
    (match) =>
      `${match[3]}-${pad(String(MONTHS.map(folded).indexOf(match[2] ?? "") + 1))}-${pad(match[1] ?? "")}`,
  );

  return [...numeric, ...written];
}

/** Every number the text states, as a value: «412 000 €» and «1.250,5» included, dates left out. */
export function numbersIn(text: string): readonly number[] {
  const withoutDates = DATE_PATTERNS.reduce((rest, pattern) => rest.replaceAll(pattern, " "), text);

  return [...withoutDates.matchAll(/\d+(?:[\s .]\d{3})*(?:,\d+)?/g)].map((match) => {
    const grouped = match[0].replaceAll(/[\s .]/g, "").replace(",", ".");

    return Number(grouped);
  });
}

/**
 * The numbers a reply may state for one evidence value: the value itself, and its euro and cent forms,
 * because a tool result may write cents where the reply writes euros.
 */
function equivalentsOf(value: number) {
  return [value, value / 100, value * 100];
}

export type FactEvidence = {
  /** Everything the model had: tool results, the turn block, the message and the instructions. */
  readonly text: string;
  /** Names of the world (entidades, places, concursos, estados) that a reply may state. */
  readonly vocabulary: readonly string[];
};

/** The facts of a reply that the evidence does not support; empty when the reply states nothing unsupported. */
export function unsupportedFacts(reply: string, evidence: FactEvidence): readonly string[] {
  const evidenceNumbers = new Set(numbersIn(evidence.text).flatMap(equivalentsOf));
  const evidenceDates = new Set(datesIn(evidence.text));
  const foldedEvidence = folded(evidence.text);

  // A numbered list's marker («1.») is not a fact the reply states.
  const body = reply.replaceAll(/^\s*\d+[.)]\s/gm, "");

  const unsupportedDates = datesIn(body)
    .filter((date) => !evidenceDates.has(date))
    .map((date) => `data «${date}»`);

  const unsupportedNumbers = numbersIn(body)
    .filter((value) => !evidenceNumbers.has(value))
    .map((value) => `número «${value}»`);

  const foldedBody = folded(body);

  const unsupportedNames = evidence.vocabulary
    .filter((name) => foldedBody.includes(folded(name)) && !foldedEvidence.includes(folded(name)))
    .map((name) => `nome «${name}»`);

  return [...unsupportedDates, ...unsupportedNumbers, ...unsupportedNames];
}
