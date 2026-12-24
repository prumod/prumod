import { Exception } from "@prumod/shared/model";

export class ConcursoNotFound extends Exception("ConcursoNotFound")<{
  message: string;
  readonly radiusKm: number;
}> {
  constructor(radiusKm: number) {
    super({ message: "O concurso não foi encontrado.", radiusKm });
  }
}
