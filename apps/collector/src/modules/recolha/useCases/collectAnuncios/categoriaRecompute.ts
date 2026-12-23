import type { CpvTable } from "../../domain/cpvTable";
import type { Clock } from "../../domain/clock";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";
import type { ConcursoRepository } from "../../repos/concurso/concurso.repository";
import type { CpvTableStateRepository } from "../../repos/cpvTableState/cpvTableState.repository";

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
