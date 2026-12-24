import { Exception } from "@prumod/shared/model";

export class ComparisonLoteNotFound extends Exception("ComparisonLoteNotFound")<{
  message: string;
  readonly radiusKm: number;
}> {
  constructor(radiusKm: number) {
    super({ message: "Um lote da comparação já não existe.", radiusKm });
  }
}
