import type { ActionInputPayload } from "../../../../actions/actions.js";
import type { ConcursoCandidates } from "../../domain/concursoCandidates.js";
import { distanceText } from "../../domain/loteFormat.js";
import type { FindConcursoInputDto } from "./findConcurso.schema.js";

/** The candidates as the model reads them: outside the radius, a title, a distance and the radius. */
export function presentCandidates(found: ConcursoCandidates): ActionInputPayload {
  return {
    inside: found.inside.map((candidate) => ({
      concursoId: candidate.concursoId,
      titulo: candidate.titulo,
      distancia: distanceText({
        distanceKm: candidate.distanceKm,
        pointApproximate: candidate.pointApproximate,
      }),
      listado: candidate.listed,
    })),
    outside: found.outside.map((candidate) => ({
      titulo: candidate.titulo,
      distancia: `${candidate.distanceKm} km`,
      raio: `${found.radiusKm} km`,
    })),
  };
}

/** The Portuguese effect of one `findConcurso` call, which the panel shows as a step. */
export function presentFindConcursoEffect(
  input: FindConcursoInputDto,
  found: ConcursoCandidates,
): string {
  if (found.inside.length === 0 && found.outside.length === 0)
    return `Procurar concurso «${input.name}» → nenhum concurso encontrado`;

  const inside = found.inside.map(
    (candidate) =>
      `${candidate.titulo} (${distanceText({ distanceKm: candidate.distanceKm, pointApproximate: candidate.pointApproximate })})`,
  );

  const outside = found.outside.map(
    (candidate) => `${candidate.titulo} a ${candidate.distanceKm} km`,
  );

  const parts = [
    ...(inside.length === 0 ? [] : [`dentro do raio: ${inside.join("; ")}`]),
    ...(outside.length === 0
      ? []
      : [`fora do raio de ${found.radiusKm} km: ${outside.join("; ")}`]),
  ];

  return `Procurar concurso «${input.name}» → ${parts.join(". ")}`;
}
