import type { CandidateLote } from "../domain/candidateLote.js";
import type { ConcursoRecord } from "../domain/concurso.js";
import type {
  ConcursoFind,
  LoteRepository,
  Narrowing,
} from "../useCases/listLotes/lote.repository.js";

/** Holds the lotes and concursos in memory and narrows nothing: it returns every one, as the contract allows. */
export class InMemoryLoteRepository implements LoteRepository {
  constructor(
    private readonly lotes: readonly CandidateLote[] = [],
    private readonly concursos: readonly ConcursoRecord[] = [],
  ) {}

  async findCandidates(_narrowing: Narrowing) {
    return [...this.lotes];
  }

  async findConcurso(concursoId: string): Promise<ConcursoFind | null> {
    const concurso = this.concursos.find((each) => each.id === concursoId);

    if (concurso === undefined) return null;

    return {
      concurso,
      lotes: this.lotes.filter((lote) => lote.concurso.id === concursoId),
    };
  }
}
