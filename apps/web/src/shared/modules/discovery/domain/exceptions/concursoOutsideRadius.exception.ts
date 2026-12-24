import { Exception } from "@prumod/shared/model";

export class ConcursoOutsideRadius extends Exception("ConcursoOutsideRadius")<{
  message: string;
  readonly radiusKm: number;
  readonly distanceKm: number | null;
}> {
  constructor(radiusKm: number, distanceKm: number | null = null) {
    super({
      message: `O concurso está fora do raio de pesquisa de ${radiusKm} km.`,
      radiusKm,
      distanceKm,
    });
  }
}
