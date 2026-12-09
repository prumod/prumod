import { Exception } from "@prumod/shared/model";

/** Refused when no lote of the company's listing carries the concurso's id. */
export class ConcursoNotFound extends Exception("ConcursoNotFound")<{
  message: string;
  readonly radiusKm: number;
}> {
  constructor(radiusKm: number) {
    super({ message: "O concurso não foi encontrado.", radiusKm });
  }
}
