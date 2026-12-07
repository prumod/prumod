import { Exception } from "@prumod/shared/model";

/** Refused when a lote of the comparison lies outside the company's radius. */
export class ComparisonLoteOutsideRadius extends Exception("ComparisonLoteOutsideRadius")<{
  message: string;
  readonly radiusKm: number;
}> {
  constructor(radiusKm: number) {
    super({
      message: `Um lote da comparação está fora do raio de pesquisa de ${radiusKm} km.`,
      radiusKm,
    });
  }
}
