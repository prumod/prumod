import type { ActionInputPayload } from "../../../../actions/actions.js";
import type { ConcursoDetail, ConcursoLote, ConcursoOutcome } from "../../domain/concurso.js";
import { lisbonDateTime } from "../../domain/lisbon.js";
import {
  EMPTY,
  categoriaName,
  distanceText,
  estadoLabels,
  formatCount,
  formatEuros,
  portugueseDate,
  warningLabels,
} from "../../domain/loteFormat.js";

const NOT_GIVEN = "não indicado";

function presentLote(lote: ConcursoLote): ActionInputPayload {
  return {
    loteId: lote.id,
    numero: lote.numero,
    obra: lote.obra,
    categoria: categoriaName(lote.categoria),
    valor: lote.valorCents === null ? NOT_GIVEN : formatEuros(lote.valorCents),
    prazoExecucao: lote.prazoExecucaoDias === null ? NOT_GIVEN : `${lote.prazoExecucaoDias} dias`,
    distrito: lote.place.distrito ?? EMPTY,
    concelho: lote.place.concelho ?? EMPTY,
    freguesia: lote.place.freguesia ?? EMPTY,
    distancia: distanceText(lote),
    avisos: lote.warnings.map((warning) => warningLabels[warning]),
  };
}

function presentConcurso(concurso: ConcursoDetail): ActionInputPayload {
  return {
    concursoId: concurso.id,
    titulo: concurso.titulo,
    entidade: concurso.entidade,
    plataforma: concurso.plataforma ?? NOT_GIVEN,
    dataPublicacao: portugueseDate(concurso.publicationDate),
    prazoEntrega:
      concurso.deadline === null ? NOT_GIVEN : lisbonDateTime(new Date(concurso.deadline)),
    estado: estadoLabels[concurso.estado],
    alterado: concurso.alterado,
    lotes: concurso.lotes.map(presentLote),
  };
}

export type PresentedGetConcurso = {
  readonly outcome: "applied" | "refused";
  readonly reason?: "outsideRadius" | "notFound";
  readonly effect: string;
  readonly result: ActionInputPayload;
};

/**
 * The Portuguese effect and the structured result of one `getConcurso` call. A refusal says only
 * why, never the concurso's data (design «Action catalogue», radius guard).
 */
export function presentGetConcurso(outcome: ConcursoOutcome): PresentedGetConcurso {
  if (outcome.outcome === "shown") {
    const { concurso } = outcome;
    const effect = `Consultar o concurso «${concurso.titulo}» → ${formatCount(concurso.lotes.length)} dentro do raio`;

    return { outcome: "applied", effect, result: presentConcurso(concurso) };
  }

  const effect =
    outcome.reason === "outsideRadius"
      ? `O concurso está fora do raio de pesquisa de ${outcome.radiusKm} km.`
      : "O concurso não foi encontrado.";

  return {
    outcome: "refused",
    reason: outcome.reason,
    effect,
    result: { outcome: "refused", reason: outcome.reason, effect },
  };
}
