import type { Concurso } from "../../domain/Concurso.entity";
import type { CpvTable } from "../../domain/cpvTable";
import type { EntidadeAdjudicanteReadModel } from "../../domain/entidadeAdjudicante.readModel";
import type { EntidadeKey } from "../../domain/entidadeAdjudicante";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";

/** Reads and saves concursos with their anúncios, lotes and entidade adjudicante. No delete. */
export interface ConcursoRepository {
  /** The concurso that holds this anúncio, a header-only entry included, if any. */
  findByAnuncio(fonte: "dr", identificacao: string): Promise<Concurso | undefined>;
  /** The entidade with this NIPC, or, without a NIPC, with this normalised designação. */
  findEntidade(key: EntidadeKey): Promise<EntidadeAdjudicanteReadModel | undefined>;
  /** Queues a new concurso, its entidade (created or refreshed), anúncios and lotes. */
  saveNew(concurso: Concurso, batch: WriteBatch): void;
  /**
   * Queues the changes of a stored concurso: its data, and its anúncios and lotes, inserted when
   * new and updated when known by id. The entidade does not change. The concurso must come from
   * `findByAnuncio`: the batch fails with `WriteStale` when another run saved it since then, because
   * its data were worked out from what was read.
   */
  save(concurso: Concurso, batch: WriteBatch): void;
  /**
   * Queues a new `categoria_cpv` for every lote whose CPV the table now places elsewhere. It
   * changes nothing else: a company's manual categoria lives in a table this repository never
   * writes.
   */
  recomputeCategoriasCpv(table: CpvTable, batch: WriteBatch): Promise<void>;
}
