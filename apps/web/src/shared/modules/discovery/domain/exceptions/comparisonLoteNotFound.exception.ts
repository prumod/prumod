import { Exception } from "@prumod/shared/model";

/** Refused when a lote of the comparison no longer exists. */
export class ComparisonLoteNotFound extends Exception("ComparisonLoteNotFound")<{
  message: string;
  readonly radiusKm: number;
}> {
  constructor(radiusKm: number) {
    super({ message: "Um lote da comparação já não existe.", radiusKm });
  }
}
