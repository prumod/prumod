import { Exception } from "@prumod/shared/model";

/** Refused when every lote of the concurso lies outside the company's radius. */
export class ConcursoOutsideRadius extends Exception("ConcursoOutsideRadius")<{
  message: string;
  readonly radiusKm: number;
}> {
  constructor(radiusKm: number) {
    super({
      message: `O concurso está fora do raio de pesquisa de ${radiusKm} km.`,
      radiusKm,
    });
  }
}
