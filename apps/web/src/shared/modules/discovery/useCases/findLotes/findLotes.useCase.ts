import { ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import { RadiusFilter } from "../../domain/RadiusFilter.js";
import type { LoteRepository } from "../../repos/lote/lote.repository.js";
import type { ListLotesContext } from "../listLotes/listLotes.useCase.js";

export type FoundLote = {
  readonly id: string;
  readonly numero: number;
  readonly concursoTitulo: string;
  readonly insideRadius: boolean;
  readonly distanceKm: number | null;
};

export type LotesFound = {
  readonly found: readonly FoundLote[];
  readonly unknown: readonly string[];
};

export class FindLotesUseCase {
  constructor(private readonly dependencies: { lotes: LoteRepository; places: PlaceCatalogue }) {}

  async execute(context: ListLotesContext, ids: readonly string[]): Promise<Result<LotesFound>> {
    const { lotes, places } = this.dependencies;
    const radius = new RadiusFilter(context.company, places);
    const read = await lotes.findLotes(context.company.id, ids);

    const found = read.map((lote): FoundLote => ({
      id: lote.id,
      numero: lote.numero,
      concursoTitulo: lote.concurso.titulo,
      insideRadius: radius.admits(lote),
      distanceKm: radius.distanceKmOf(lote),
    }));

    const known = new Set(found.map((lote) => lote.id));

    return ok({ found, unknown: ids.filter((id) => !known.has(id)) });
  }
}
