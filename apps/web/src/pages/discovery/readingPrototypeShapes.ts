import type { PrototypeConcurso } from "./readingPrototypeData.js";

export type Lote = PrototypeConcurso["lotes"][number];

export type LoteGroup = {
  readonly name: string;
  readonly numbers: readonly string[];
  readonly description: string | undefined;
  readonly lote: Lote;
};

export type Moment = {
  readonly day: string;
  readonly month: string;
  readonly year: string;
  readonly time: string | undefined;
  readonly weekday: string;
  readonly order: number;
};

const months = [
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

const weekdays = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const dayLength = 86_400_000;

const unstated = new Set(["", "—", "Indeterminado", "Indeterminada"]);

export function stated(value: string) {
  return unstated.has(value) ? undefined : value;
}

export function factOf(concurso: PrototypeConcurso, label: string) {
  return stated(concurso.factos.find((fact) => fact.label === label)?.value ?? "");
}

export function momentOf(text: string | undefined): Moment | undefined {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}:\d{2}))?/.exec(text ?? "");

  if (!match) return undefined;

  const [, day, month, year, time] = match;
  const order = Date.UTC(Number(year), Number(month) - 1, Number(day));

  return {
    day: String(Number(day)),
    month: months[Number(month) - 1],
    year,
    time,
    weekday: weekdays[new Date(order).getUTCDay()],
    order,
  };
}

export function deadlineOf(concurso: PrototypeConcurso) {
  return momentOf(factOf(concurso, "Prazo de entrega"));
}

export function longDate(moment: Moment) {
  return `${moment.day} de ${moment.month} de ${moment.year}`;
}

export function shortDate(moment: Moment) {
  return `${moment.day} ${moment.month.slice(0, 3)} ${moment.year}`;
}

export function daysBetween(from: Moment, to: Moment) {
  return Math.round((to.order - from.order) / dayLength);
}

export function amountOf(value: string) {
  const digits = value.replaceAll(/\D/g, "");

  return digits ? Number(digits) : undefined;
}

export function descriptionOf(titulo: string, obra: string) {
  const title = titulo.trim();
  const work = obra.trim();
  const repeats = work.toLocaleLowerCase("pt-PT").startsWith(title.toLocaleLowerCase("pt-PT"));
  const rest = work.slice(title.length);

  if (/^lote \d+$/i.test(work)) return undefined;

  if (!repeats || /^\p{L}/u.test(rest)) return work;

  const own = rest.replace(/^[\s:–-]+/, "");

  return own ? own.charAt(0).toLocaleUpperCase("pt-PT") + own.slice(1) : undefined;
}

export function subtitleOf(concurso: PrototypeConcurso) {
  return concurso.lotes.length === 1
    ? descriptionOf(concurso.titulo, concurso.lotes[0].obra)
    : undefined;
}

export function placeOf(lote: Lote) {
  const parish = lote.freguesia.replace(` - ${lote.concelho}`, "");
  const parts = [parish, lote.concelho, lote.distrito].filter((part) => stated(part));

  return parts.length > 0 ? [...new Set(parts)].join(", ") : undefined;
}

export function placesOf(concurso: PrototypeConcurso) {
  return [...new Set(concurso.lotes.flatMap((lote) => placeOf(lote) ?? []))];
}

export function warningsOf(lote: Lote) {
  return lote.avisos.filter((aviso) => !aviso.startsWith("Valor não indicado"));
}

export function durationOf(concurso: PrototypeConcurso) {
  const days = concurso.lotes.flatMap((lote) => amountOf(lote.prazo) ?? []);
  const shortest = Math.min(...days);
  const longest = Math.max(...days);

  if (days.length === 0) return undefined;

  return shortest === longest ? `${longest} dias` : `${shortest} a ${longest} dias`;
}

export function alterationsOf(concurso: PrototypeConcurso) {
  return concurso.anuncios.filter((anuncio) => anuncio.tipo !== "Anúncio");
}

export function groupName(numbers: readonly string[]) {
  const first = Number(numbers[0]);
  const consecutive = numbers.every((number, index) => Number(number) === first + index);

  if (numbers.length === 1) return `Lote ${numbers[0]}`;

  if (consecutive && numbers.length > 2) return `Lotes ${numbers[0]} a ${numbers.at(-1)}`;

  return `Lotes ${numbers.slice(0, -1).join(", ")} e ${numbers.at(-1)}`;
}

export function loteGroupsOf(concurso: PrototypeConcurso): readonly LoteGroup[] {
  const keyed = concurso.lotes.map((lote) => {
    const description = descriptionOf(concurso.titulo, lote.obra);

    return { lote, description, key: JSON.stringify({ ...lote, numero: "", obra: description }) };
  });

  return [...new Set(keyed.map((each) => each.key))].map((key) => {
    const same = keyed.filter((each) => each.key === key);
    const numbers = same.map((each) => each.lote.numero);

    return {
      name: groupName(numbers),
      numbers,
      description: same[0].description,
      lote: same[0].lote,
    };
  });
}
