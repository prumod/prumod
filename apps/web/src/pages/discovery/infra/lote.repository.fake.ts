import type { CandidateLote } from "../domain/candidateLote.js";
import type { LoteRepository, Narrowing } from "../useCases/listLotes/lote.repository.js";

/** Holds the lotes in memory and narrows nothing: it returns every one, as the contract allows. */
export class InMemoryLoteRepository implements LoteRepository {
  constructor(private readonly lotes: readonly CandidateLote[] = []) {}

  async findCandidates(_narrowing: Narrowing) {
    return [...this.lotes];
  }
}
