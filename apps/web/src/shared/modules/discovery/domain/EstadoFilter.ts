import type { CandidateLoteReadModel } from "./candidateLote.readModel.js";
import type { FilterEstado } from "./discoverySearch.js";
import { estadoOf } from "./estado.js";
import type { LoteFilter } from "./lote.filter.js";

export class EstadoFilter implements LoteFilter {
  constructor(
    private readonly marked: readonly FilterEstado[],
    private readonly now: Date,
  ) {}

  admits(lote: CandidateLoteReadModel) {
    if (this.marked.length === 0) return true;

    const estado = estadoOf(lote.concurso, this.now);

    return estado === "prazoNaoIndicado" || this.marked.includes(estado);
  }
}
