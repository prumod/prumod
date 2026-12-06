import { Spy } from "@prumod/shared/model";
import type {
  CandidateLoteReadModel,
  ComparisonLoteReadModel,
} from "../../domain/candidateLote.readModel.js";
import type {
  ConcursoReadModel,
  ConcursoWithLotesReadModel,
} from "../../domain/concurso.readModel.js";
import { titleHoldsWords } from "../../domain/concursoName.js";
import type { EntidadeReadModel } from "../../domain/entidade.readModel.js";
import type { LoteRepository, Narrowing } from "./lote.repository.js";

/** Holds the lotes and concursos in memory and narrows nothing: it returns every one, as the contract allows. */
export class InMemoryLoteRepositorySpy extends Spy<LoteRepository> implements LoteRepository {
  constructor(
    private readonly lotes: readonly CandidateLoteReadModel[] = [],
    private readonly concursos: readonly ConcursoReadModel[] = [],
  ) {
    super();
  }

  async findCandidates(narrowing: Narrowing) {
    this.record("findCandidates", narrowing);

    return [...this.lotes];
  }

  async findLotes(ids: readonly string[]): Promise<ComparisonLoteReadModel[]> {
    this.record("findLotes", ids);

    const wanted = new Set(ids);

    return this.lotes
      .filter((lote) => wanted.has(lote.id))
      .map((lote) => ({
        ...lote,
        plataforma: this.concursos.find((each) => each.id === lote.concurso.id)?.plataforma ?? null,
      }));
  }

  async findEntidades(ids: readonly string[]): Promise<EntidadeReadModel[]> {
    this.record("findEntidades", ids);

    if (ids.length === 0) return [];

    const wanted = new Set(ids);
    const found = new Map<string, string>();

    for (const lote of this.lotes) {
      if (wanted.has(lote.concurso.entidadeId)) {
        found.set(lote.concurso.entidadeId, lote.concurso.entidadeDesignacao);
      }
    }

    return [...found].map(([id, designacao]) => ({ id, designacao }));
  }

  async findByTitleWords(words: readonly string[]) {
    this.record("findByTitleWords", words);

    return this.lotes.filter((lote) => titleHoldsWords(lote.concurso.titulo, words));
  }

  async findConcurso(concursoId: string): Promise<ConcursoWithLotesReadModel | null> {
    this.record("findConcurso", concursoId);

    const concurso = this.concursos.find((each) => each.id === concursoId);

    if (concurso === undefined) return null;

    return {
      concurso,
      lotes: this.lotes.filter((lote) => lote.concurso.id === concursoId),
    };
  }
}
