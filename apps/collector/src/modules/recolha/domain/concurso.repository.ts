import type { Concurso } from "./concurso.entity";
import type { EntidadeAdjudicante, EntidadeKey } from "./entidadeAdjudicante";
import type { WriteBatch } from "./writeBatch";

/** Reads and saves concursos with their anúncios, lotes and entidade adjudicante. No delete. */
export interface ConcursoRepository {
  /** The concurso that holds this anúncio, if any. */
  findByAnuncio(fonte: "dr", identificacao: string): Promise<Concurso | undefined>;
  /** The entidade with this NIPC, or, without a NIPC, with this normalised designação. */
  findEntidade(key: EntidadeKey): Promise<EntidadeAdjudicante | undefined>;
  /** Queues a new concurso, its entidade (created or refreshed), anúncios and lotes. */
  saveNew(concurso: Concurso, batch: WriteBatch): void;
}
