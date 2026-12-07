import type { CpvTable } from "../../domain/cpvTable";
import type { Clock } from "../../domain/clock";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";
import type { ConcursoRepository } from "../../repos/concurso/concurso.repository";
import type { CpvTableStateRepository } from "../../repos/cpvTableState/cpvTableState.repository";

/**
 * Reads every lote's categoria of the CPV again when the CPV table is not the one the stored
 * categorias come from (design #205). The new categorias and the table's hash go in one batch, so
 * the two never disagree. It never touches a company's manual categoria.
 */
export class CategoriaRecomputeService {
  constructor(
    private readonly dependencies: {
      concursos: ConcursoRepository;
      cpvState: CpvTableStateRepository;
      batches: WriteBatches;
      cpvTable: CpvTable;
      clock: Clock;
    },
  ) {}

  /** Recomputes when the table's hash differs from the applied one, or none was applied yet. */
  async run() {
    const { concursos, cpvState, batches, cpvTable, clock } = this.dependencies;
    const hash = await cpvTable.hash();

    if ((await cpvState.appliedHash()) === hash) return;

    const batch = batches.open();

    await concursos.recomputeCategoriasCpv(cpvTable, batch);
    cpvState.recordApplied(hash, clock.now(), batch);
    await batch.commit();
  }
}
