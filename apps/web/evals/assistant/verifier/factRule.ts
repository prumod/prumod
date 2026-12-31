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

export function folded(text: string) {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Mn}/gu, "")
    .toLowerCase();
}

function pad(value: string) {
  return value.padStart(2, "0");
}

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

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

const PLACE_CODE = /\bcódigo \d+/gi;

const NUMBER = /(\d+(?:[\s .]\d{3})*(?:,\d+)?)(?:\s+(milhões|milhão|mil)(?![\p{L}\p{N}]))?/gu;

export function numbersIn(text: string): readonly number[] {
  const withoutDates = [UUID, ...DATE_PATTERNS].reduce(
    (rest, pattern) => rest.replaceAll(pattern, " "),
    text,
  );

  return [...withoutDates.matchAll(NUMBER)].map((match) => {
    const grouped = (match[1] ?? "").replaceAll(/[\s .]/g, "").replace(",", ".");
    const scale = match[2] === undefined ? 1 : match[2] === "mil" ? 1_000 : 1_000_000;

    return Number(grouped) * scale;
  });
}

function equivalentsOf(value: number) {
  return [value, value / 100, value * 100];
}

export type FactEvidence = {
  readonly text: string;
  readonly vocabulary: readonly string[];
};

export function unsupportedFacts(reply: string, evidence: FactEvidence): readonly string[] {
  const evidenceNumbers = new Set(
    numbersIn(evidence.text.replaceAll(PLACE_CODE, " ")).flatMap(equivalentsOf),
  );

  const evidenceDates = new Set(datesIn(evidence.text));
  const foldedEvidence = folded(evidence.text);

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
