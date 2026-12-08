import { err, ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import { ComparisonLoteNotFound } from "../../domain/exceptions/comparisonLoteNotFound.exception.js";
import { ComparisonLoteOutsideRadius } from "../../domain/exceptions/comparisonLoteOutsideRadius.exception.js";
import type {
  ComparisonLoteReadModel,
  LotePlaceKind,
} from "../../domain/candidateLote.readModel.js";
import { estadoOf, type Estado } from "../../domain/estado.js";
import type { LoteComparison } from "../../domain/LoteComparison.value.js";
import type { ListedLote } from "../../domain/loteList.js";
import { listedLoteOf } from "../../domain/listedLote.js";
import { RadiusFilter } from "../../domain/RadiusFilter.js";
import type { LoteRepository } from "../../repos/lote/lote.repository.js";
import type { ListLotesContext } from "../listLotes/listLotes.useCase.js";

/** A lote in the comparison: its listed fields, and the concurso and the lote's own fields it compares. */
export type ComparedLote = ListedLote & {
  /** The kind of place, so the view model can name a «Todas» lote as its concelho. */
  readonly placeKind: LotePlaceKind;
  /** Null is «Prazo de execução não indicado no anúncio». */
  readonly prazoExecucaoDias: number | null;
  readonly concurso: {
    readonly titulo: string;
    /** «Prazo terminado» and the other estados of the concurso, as the consulta shows it (PRD rule 16). */
    readonly estado: Estado;
    /** Null is «Plataforma» not named by the anúncio. */
    readonly plataforma: string | null;
    /** An ISO 8601 instant; null is «Prazo de entrega não indicado no anúncio». */
    readonly deadline: string | null;
  };
};

/**
 * What the comparison answers: the lotes in the order the person chose them, or why they do not
 * compare. The radius is the only limit; the listing's filters do not apply.
 */
export type ComparisonOutcome =
  | { readonly outcome: "shown"; readonly lotes: readonly ComparedLote[] }
  | {
      readonly outcome: "refused";
      readonly reason: "outsideRadius" | "notFound";
      readonly radiusKm: number;
    };

function comparedLoteOf(
  lote: ComparisonLoteReadModel,
  radius: RadiusFilter,
  places: PlaceCatalogue,
  now: Date,
): ComparedLote {
  return {
    ...listedLoteOf(lote, radius, places),
    placeKind: lote.placeKind,
    prazoExecucaoDias: lote.prazoExecucaoDias,
    concurso: {
      titulo: lote.concurso.titulo,
      estado: estadoOf(lote.concurso, now),
      plataforma: lote.plataforma,
      deadline: lote.concurso.deadline === null ? null : lote.concurso.deadline.toISOString(),
    },
  };
}

/** Reads the lotes of a comparison; a lote outside the radius, or one that no longer exists, refuses it. */
export class GetComparisonUseCase {
  constructor(private readonly dependencies: { lotes: LoteRepository; places: PlaceCatalogue }) {}

  async execute(
    context: ListLotesContext,
    comparison: LoteComparison,
  ): Promise<
    Result<readonly ComparedLote[], ComparisonLoteNotFound | ComparisonLoteOutsideRadius>
  > {
    const { lotes, places } = this.dependencies;
    const radiusKm = context.company.radius;

    const found = await lotes.findLotes(context.company.id, comparison.loteIds);
    const byId = new Map(found.map((lote) => [lote.id, lote] as const));

    const chosen = comparison.loteIds.flatMap((id) => {
      const lote = byId.get(id);

      return lote === undefined ? [] : [lote];
    });

    if (chosen.length < comparison.loteIds.length) {
      return err(new ComparisonLoteNotFound(radiusKm));
    }

    const radius = new RadiusFilter(context.company, places);

    if (!chosen.every((lote) => radius.admits(lote))) {
      return err(new ComparisonLoteOutsideRadius(radiusKm));
    }

    return ok(chosen.map((lote) => comparedLoteOf(lote, radius, places, context.now)));
  }
}
