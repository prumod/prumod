import { Exception } from "@prumod/shared/model";

/**
 * Refused when every lote of the concurso lies outside the company's radius. It carries the
 * distance of the concurso's nearest lote with a point, null when no lote has one, so the assistant
 * can say how far the concurso is (design «Action catalogue», radius guard).
 */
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
