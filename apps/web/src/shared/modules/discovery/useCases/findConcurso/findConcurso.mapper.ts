import type { ActionInputPayload } from "../../../../actions/actions.js";
import type { ConcursoCandidates } from "../../domain/concursoCandidates.js";
import { distanceText } from "../../domain/loteFormat.js";
import type { FindConcursoInputDto } from "./findConcurso.schema.js";

/** What the model reads when the lists leave concursos out, and what the panel shows. */
const cutNotice =
  "há mais concursos com este nome do que os mostrados; use um nome mais específico";

const outsideDistanceText = (distanceKm: number | null) =>
  distanceKm === null ? "distância desconhecida" : `${distanceKm} km`;

/** The candidates as the model reads them: outside the radius, a title, a distance and the radius. */
export function presentCandidates(found: ConcursoCandidates): ActionInputPayload {
  const candidates = {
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
      distancia: outsideDistanceText(candidate.distanceKm),
      raio: `${found.radiusKm} km`,
    })),
  };

  return found.cut ? { ...candidates, aviso: `Atenção: ${cutNotice}.` } : candidates;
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

  const outside = found.outside.map((candidate) =>
    candidate.distanceKm === null
      ? `${candidate.titulo} (${outsideDistanceText(null)})`
      : `${candidate.titulo} a ${candidate.distanceKm} km`,
  );

  const parts = [
    ...(inside.length === 0 ? [] : [`dentro do raio: ${inside.join("; ")}`]),
    ...(outside.length === 0
      ? []
      : [`fora do raio de ${found.radiusKm} km: ${outside.join("; ")}`]),
  ];

  return `Procurar concurso «${input.name}» → ${[...parts, ...(found.cut ? [cutNotice] : [])].join(". ")}`;
}
