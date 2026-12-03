import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ConcursoLote, ConcursoOutcome } from "../../domain/concurso.js";
import { estadoOf } from "../../domain/estado.js";
import { listedLoteOf } from "../../domain/listedLote.js";
import { RadiusFilter } from "../../domain/radius.filter.js";
import type { ListLotesContext } from "../listLotes/listLotes.useCase.js";
import type { LoteRepository } from "../listLotes/lote.repository.js";

/**
 * Opens one concurso for the consulta. The company's radius is the only limit: the concurso opens
 * when one of its lotes is inside it, and the consulta shows the lotes inside it. The listing's
 * filters do not apply, so a concurso stays open when the filters stop listing it.
 */
export class GetConcursoUseCase {
  constructor(private readonly dependencies: { lotes: LoteRepository; places: PlaceCatalogue }) {}

  async execute(context: ListLotesContext, concursoId: string): Promise<ConcursoOutcome> {
    const { lotes, places } = this.dependencies;
    const radiusKm = context.company.radius.km;

    const found = await lotes.findConcurso(concursoId);

    if (found === null) return { outcome: "refused", reason: "notFound", radiusKm };

    const radius = new RadiusFilter(context.company, places);

    const inside = found.lotes
      .filter((lote) => radius.admits(lote))
      .toSorted((one, other) => one.numero - other.numero);

    if (inside.length === 0) return { outcome: "refused", reason: "outsideRadius", radiusKm };

    const { concurso } = found;

    return {
      outcome: "shown",
      concurso: {
        id: concurso.id,
        titulo: concurso.titulo,
        entidade: concurso.entidade,
        plataforma: concurso.plataforma,
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline === null ? null : concurso.deadline.toISOString(),
        estado: estadoOf(concurso, context.now),
        alterado: concurso.alterado,
        anuncios: concurso.anuncios,
        lotes: inside.map(
          (lote): ConcursoLote => ({
            ...listedLoteOf(lote, radius, places),
            prazoExecucaoDias: lote.prazoExecucaoDias,
          }),
        ),
      },
    };
  }
}
