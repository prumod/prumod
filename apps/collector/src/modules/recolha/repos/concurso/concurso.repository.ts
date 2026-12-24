import type { Concurso } from "../../domain/Concurso.entity";
import type { CpvTable } from "../../domain/cpvTable";
import type { EntidadeAdjudicanteReadModel } from "../../domain/entidadeAdjudicante.readModel";
import type { EntidadeKey } from "../../domain/entidadeAdjudicante";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";

export interface ConcursoRepository {
  findByAnuncio(fonte: "dr", identificacao: string): Promise<Concurso | undefined>;
  findEntidade(key: EntidadeKey): Promise<EntidadeAdjudicanteReadModel | undefined>;
  saveNew(concurso: Concurso, batch: WriteBatch): void;
  save(concurso: Concurso, batch: WriteBatch): void;
  recomputeCategoriasCpv(table: CpvTable, batch: WriteBatch): Promise<void>;
}
