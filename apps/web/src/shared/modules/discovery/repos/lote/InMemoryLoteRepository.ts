import type { CandidateLoteReadModel } from "../../domain/candidateLote.readModel.js";
import type {
  ConcursoReadModel,
  ConcursoWithLotesReadModel,
} from "../../domain/concurso.readModel.js";
import type { LoteRepository, Narrowing } from "./lote.repository.js";

/** Holds the lotes and concursos in memory and narrows nothing: it returns every one, as the contract allows. */
export class InMemoryLoteRepository implements LoteRepository {
  constructor(
    private readonly lotes: readonly CandidateLoteReadModel[] = [],
    private readonly concursos: readonly ConcursoReadModel[] = [],
  ) {}

  async findCandidates(_narrowing: Narrowing) {
    return [...this.lotes];
  }

  async findConcurso(concursoId: string): Promise<ConcursoWithLotesReadModel | null> {
    const concurso = this.concursos.find((each) => each.id === concursoId);

    if (concurso === undefined) return null;

    return {
      concurso,
      lotes: this.lotes.filter((lote) => lote.concurso.id === concursoId),
    };
  }
}
