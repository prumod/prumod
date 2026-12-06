import { err, Exception, ok, Value } from "@prumod/shared/model";

// A comparison puts 2 to 4 lotes side by side (PRD story 23, «Comparar aceita 2 a 4 lotes»).
const minimumLotes = 2;
const maximumLotes = 4;

export class InvalidComparisonSize extends Exception("InvalidComparisonSize")<{
  message: string;
  count: number;
}> {
  constructor(count: number) {
    super({
      count,
      message: `A comparison takes ${minimumLotes} to ${maximumLotes} lotes, not ${count}.`,
    });
  }
}

/** The distinct lote ids a comparison shows, in the order the person chose them. */
export type LoteComparison = Value<"LoteComparison", null, { readonly loteIds: readonly string[] }>;

export const LoteComparison = {
  make: Value.make<LoteComparison>()((loteIds: readonly string[]) => {
    const unique = [...new Set(loteIds)];

    return unique.length >= minimumLotes && unique.length <= maximumLotes
      ? ok({ value: null, loteIds: unique })
      : err(new InvalidComparisonSize(unique.length));
  }),
};
